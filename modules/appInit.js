window.INSTANCE = null;
import * as THREE_OG from 'three';

import { WebGPURenderer } from 'three/webgpu'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { LDrawLoader } from 'three/addons/loaders/LDrawLoader.js';
import { LDrawConditionalLineMaterial } from 'three/addons/materials/LDrawConditionalLineMaterial.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import Stats from 'three/addons/libs/stats.module.js';

import { metadata } from "./metadata.js";
import { settings, mergeConfig } from "../settings.js";
import { ldrawColors } from "../color.js";
import { SceneGraph } from './scenegraph.js';
import { applyTransparent, applyHdri, applyDark } from "./uiExports.js";
import { GridClass, snapToGrid } from './grid.js';
import { updateSceneData } from "./updatescenedata.js";
import { deletePart, getPartByUUID, movePart } from './partMutations.js';

let THREE_LD = { OrbitControls: OrbitControls, TransformControls: TransformControls, LDrawLoader: LDrawLoader, GLTFExporter: GLTFExporter, OBJExporter: OBJExporter, HDRLoader: HDRLoader, RGBELoader: HDRLoader, OBJExporter, OBJExporter };
let THREE = { ...THREE_OG, ...THREE_LD };

class Experience {
    constructor() {
        if (INSTANCE) {
            return INSTANCE;
        }
        INSTANCE = this;
        this.create();
    }

    create() {
        // Scene container
        let container = document.getElementById('scene');
        document.body.appendChild(container);

        // Scene
        this.scene = new THREE.Scene();
        window.scene = this.scene;
        window.scenegraph = new SceneGraph(this.scene, ldrawColors, metadata.ldraw.icon_path);
        mergeConfig(this.scene.userData, settings);

        // WebGl renderer
        let options = { alpha: true, antialias: true, precision: "mediump" };
        if (!this.scene.userData.use_webgpu) {
            this.renderer = new THREE.WebGLRenderer(options);
        } else {
            this.renderer = new WebGPURenderer(options);
        }

        this.renderer.outputColorSpace = THREE.SRGBColorSpace;

        // @the_an0nym pointed out how if your screen resolution isn't 100% (and in some cases just always), the scene looks blurry
        this.renderer.setPixelRatio(window.devicePixelRatio);
        container.appendChild(this.renderer.domElement);
        this.renderer.setSize(window.innerWidth, window.innerHeight);

        this.ui_toggles(this.scene.userData);
        this.update_camera();

        // Lighting
        this.ambient_lighting = new THREE.AmbientLight(0xffffff, 1);
        this.scene.add(this.ambient_lighting);

        this.directional_lighting = new THREE.DirectionalLight(0xffffff, 2);
        this.directional_lighting.position.set(250, 360, 250);
        this.scene.add(this.directional_lighting);

        this.transformControls = new THREE.TransformControls(this.camera, this.renderer.domElement);
        this.transformControls.size = 0.75;
        this.transformControls.setSpace('local');
        this.scene.add(this.transformControls.getHelper());

        this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.8;
        window.controls = this.controls;

        let grid_class = new GridClass(THREE);
        grid_class.create();

        // please read ldrawloader docs before changing these values
        const loading_manager = SetManager();
        window.ldraw_loader = new THREE.LDrawLoader(loading_manager);
        window.ldraw_loader.preloadMaterials(metadata.ldraw.parts_path + 'colors/ldconfig.ldr');
        window.ldraw_loader.setConditionalLineMaterial(LDrawConditionalLineMaterial);
        window.ldraw_loader.setPath(metadata.ldraw.parts_path + 'actual/');
        window.ldraw_loader.setPartsLibraryPath(metadata.ldraw.parts_path + 'actual/');
        window.ldraw_loader.separateObjects = true;

        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();
        let _clipboard = null;

        window.addEventListener('keydown', (event) => {
            let activeElement = document.activeElement;

            if (activeElement.tagName === "INPUT" || activeElement.tagName === "TEXTAREA") {
                return;
            }

            if (event.ctrlKey) {
                switch (event.code) {
                    case 'KeyC':
                        event.preventDefault();
                        _clipboard = duplicatePart();
                        break
                    case 'KeyV':
                        event.preventDefault();
                        if(_clipboard && _clipboard.isMesh && _clipboard?.userData?.ldraw) {
                            this.scene.add(_clipboard);
                            statehistory.saveState(generateSceneJSON());
                        }
                        break
                    case 'KeyS':
                        event.preventDefault();
                        document.getElementById("save-popup").style.display = "block";
                        break
                    case 'KeyD':
                        event.preventDefault();
                        let decal = new Decalify(this.scene, this.camera, THREE, this.renderer, this.controls);
                        decal.init_ui();
                        break
                    case 'KeyZ':
                        event.preventDefault();
                        window.statehistory.undo();
                        break
                    case 'KeyY':
                        event.preventDefault();
                        window.statehistory.redo();
                        break
                }
            } else {
                switch (event.code) {
                    case 'KeyT':
                        movePart('drag');
                        break;
                    case 'KeyR':
                        movePart('rotate');
                        break;
                    case 'KeyS':
                        movePart('scale');
                        break;
                    case 'Escape':
                        event.preventDefault();
                        selector.clearSelection(multiSelectedObject);
                        break
                    case 'KeyG':
                        groupParts(selectionGroup);
                        break
                    case 'Delete':
                        deletePart(getPartByUUID());
                        break
                    case 'ArrowUp':
                        event.preventDefault();
                        multiSelectedObject.rotation.x -= THREE.MathUtils.degToRad(45);
                        updateSceneData(this.scene, window.blockGroups);
                        break;
                    case 'ArrowDown':
                        event.preventDefault();
                        multiSelectedObject.rotation.x += THREE.MathUtils.degToRad(45);
                        updateSceneData(this.scene, window.blockGroups);
                        break;
                    case 'ArrowLeft':
                        event.preventDefault();
                        multiSelectedObject.rotation.y -= THREE.MathUtils.degToRad(45);
                        updateSceneData(this.scene, window.blockGroups);
                        break;
                    case 'ArrowRight':
                        event.preventDefault();
                        multiSelectedObject.rotation.y += THREE.MathUtils.degToRad(45);
                        updateSceneData(this.scene, window.blockGroups);
                        break;
                }
            }
        })

        document.getElementById('move-block-t').addEventListener('click', () => {
            movePart('drag');
        });

        document.getElementById('move-block-r').addEventListener('click', () => {
            movePart('rotate');
        });

        window.addEventListener('resize', () => {
            this.onWindowResize();
        });

        let init_control_drag = false;
        this.controls.addEventListener('change', () => {
            document.querySelector("#current-camera .pos").innerText = Math.round(this.camera.position.x) + ", " + Math.round(this.camera.position.y) + ", " + Math.round(this.camera.position.z);
        });

        this.transformControls.addEventListener('mouseDown', () => {
            this.controls.enabled = false;
        });

        this.transformControls.addEventListener('mouseUp', () => {
            this.controls.enabled = true;
            statehistory.saveState(generateSceneJSON());
        });

        this.transformControls.addEventListener('dragging-changed', (event) => {
            this.controls.enabled = !event.value;
        });

        this.transformControls.addEventListener('mouseDown', () => {
            let obj = this.transformControls.object;
            if (!obj) {
                return;
            }

            if (!obj.userData.originalTransform) {
                obj.userData.originalTransform = {
                    pos: new THREE.Vector3(),
                    quat: new THREE.Quaternion(),
                    rot: new THREE.Euler()
                };
            }

            obj.updateMatrixWorld(true);
            obj.userData.originalTransform.pos.copy(obj.position);
            obj.userData.originalTransform.quat.copy(obj.quaternion);
            obj.userData.originalTransform.rot.copy(obj.rotation);

            init_control_drag = true;
        });

        this.transformControls.addEventListener('objectChange', () => {
            const obj = this.transformControls.object;
            if (!obj) {
                return;
            }

            if (!this.scene.userData.noSnap && obj.userData.originalTransform) {
                const orig = obj.userData.originalTransform;

                if (init_control_drag) {
                    obj.updateMatrixWorld(true);
                    init_control_drag = false;
                }

                const delta_pos = new THREE.Vector3().subVectors(obj.position, orig.pos);
                const snapped_pos = new THREE.Vector3(
                    snapToGrid(delta_pos.x, 10),
                    snapToGrid(delta_pos.y, 4),
                    snapToGrid(delta_pos.z, 10)
                );
                obj.position.copy(orig.pos).add(snapped_pos);

                const snapAngle = THREE.MathUtils.degToRad(45);
                const delta_quat = new THREE.Quaternion().multiplyQuaternions(obj.quaternion, orig.quat.clone().invert());

                const delta_euler = new THREE.Euler().setFromQuaternion(delta_quat, 'XYZ');
                const snapped_euler = new THREE.Euler(
                    Math.round(delta_euler.x / snapAngle) * snapAngle,
                    Math.round(delta_euler.y / snapAngle) * snapAngle,
                    Math.round(delta_euler.z / snapAngle) * snapAngle,
                    'XYZ'
                );

                const snapped_delta_quat = new THREE.Quaternion().setFromEuler(snapped_euler);
                obj.quaternion.multiplyQuaternions(snapped_delta_quat, orig.quat);

                obj.pos = obj.position.clone();
                obj.rot = obj.rotation.clone();
            }

            let grid = new GridClass(THREE);
            grid.update(obj);
            updateSceneData(this.scene, window.blockGroups);
        });

        if (document.querySelector('.stats-contain')) {
            this.stats = new Stats();
            this.stats.dom.classList.add('stats');
            this.stats.dom.style.left = '';
            this.stats.dom.style.top = '';
            document.querySelector('.stats-contain').appendChild(this.stats.dom);
        }

        document.title = metadata.title;

        let versionstrings = document.querySelectorAll('.version-string');
        versionstrings.forEach(elm => {
            elm.textContent = window.version;
        });

        if (document.getElementById("preloaded-logo")) {
            document.getElementById("preloaded-logo").style.display = "none";
        }

        this.initRenderer();
        this.initUrls();
    }

    initUrls() {
        let params = new URLSearchParams(window.location.search);
        let creId = params.get("creId");

        if (creId !== undefined && creId !== null) {
            loadJSONFromCloud(creId, true);
        }

        if(params.get("my_creations") !== undefined && params.get("my_creations") === 'true') {
            let cloud = new fromCloud(start_url, _UserAuth);
            let page = false;
            let open = false;

            if(params.get("page") === 'true') page = true;
            if(params.get("open") === 'true') open = true;

            cloud.get_user_creations(open, page);
        }
    }

    async initRenderer() {
        if (this.scene.userData.use_webgpu) {
            await this.renderer.init();
        }

        if (this.stats) {
            document.querySelector('.stats-contain').appendChild(this.stats.domElement);
        }

        this.animate();
    }

    animate = () => {
        if (this.stats) {
            this.stats.update();
        }

        this.controls.update();
        this.renderer.render(this.scene, this.camera);

        window.animationFrameId = requestAnimationFrame(this.animate);
    }

    // clears all scene content and restores defaults
    wipe_scene() {
        if (animationFrameId) {
            cancelAnimationFrame(animationFrameId);
        }
    
        if(multiSelectedObject) {
            selector.clearSelection();
        }
    
        let grid_class = new GridClass(THREE);
        grid_class.remove();
    
        const meshes = [];
        this.scene.traverse(function (obj) {
            if (obj.isMesh) {
                meshes.push(obj);
            }
        });
    
        meshes.forEach(function (obj) {
            if (obj.geometry) {
                obj.geometry.dispose();
            }
    
            if (obj.material) {
                if (Array.isArray(obj.material)) {
                    obj.material.forEach(function (mat) {
                        mat.dispose();
                    });
                } else {
                    obj.material.dispose();
                }
            }
        });
    
        if (window.blockGroups && window.blockGroups.length > 0) {
            window.blockGroups.forEach(function (g) {
                g.traverse(function (child) {
                    if (child.geometry) {
                        child.geometry.dispose();
                    }
    
                    if (child.material) {
                        if (Array.isArray(child.material)) {
                            child.material.forEach(function (mat) {
                                mat.dispose();
                            });
                        } else {
                            child.material.dispose();
                        }
                    }
                });
            });
        }
    
        this.scene.updateMatrixWorld(true);
        this.scene.clear();
        document.getElementById('scene').removeChild(this.renderer.domElement);

        this.INSTANCE = null;
        this.create();

        window.scenegraph.updategraph();
        window.history.pushState(null, '', window.location.pathname);
    }

    ui_toggles(settings) {
        // transparent ui
        if (settings.ui_trans) {
            applyTransparent(settings.ui_trans);
            document.getElementById("trans-enable").setAttribute('checked', 'true');
        } else {
            document.getElementById("trans-enable").setAttribute('checked', 'false');
        }

        // hdri
        if (settings.use_hdri) {
            applyHdri(settings.use_hdri, settings.hdri_background);
            document.getElementById("hdr-enable").setAttribute('checked', 'true');
            document.getElementById("hdr-background-enable").checked = settings.hdri_background;
        } else {
            document.getElementById("hdr-enable").setAttribute('checked', 'false');
            document.getElementById("hdr-background-enable").setAttribute('checked', 'false');
        }

        // webgpu
        if (settings.use_webgpu) {
            document.getElementById("gpu-enable").checked = true;
        } else {
            document.getElementById("gpu-enable").checked = false;
        }

        // darkmode
        applyDark();

        // lines
        if (settings.displayLines) {
            document.getElementById("display-lines-enable").checked = true;
        } else {
            document.getElementById("display-lines-enable").checked = false;
        }

        if (settings.export_full_scene) {
            document.getElementById("export-fullscene-enable").checked = true;
        } else {
            document.getElementById("export-fullscene-enable").checked = false;
        }

        if (settings.noSnap) {
            document.getElementById("snapping-enable").checked = false;
        } else {
            document.getElementById("snapping-enable").checked = true;
        }
    }

    update_camera = () => {
        let activeId = this.scene.userData.activeCameraId ?? 0;
        let cameraScene = this.scene.userData.camera;
        let camConfig = cameraScene.find(c => c.id === activeId);

        if (camConfig) {
            if (this.scene.background && !this.scene._savedHdriMap) {
                this.scene._savedHdriMap = this.scene.background;
            }

            if (camConfig.type === "orthographic") {
                if (this.scene.userData.flatcamera != true) {
                    this.scene.userData.flatcamera = true;
                }

                this.camera = new THREE.OrthographicCamera(
                    window.innerWidth / -2, window.innerWidth / 2,
                    window.innerHeight / 2, window.innerHeight / -2,
                    0.1, 10000
                );
                this.camera.zoom = 2;

                this.scene.background = new THREE.Color(0x1a1a1a);
                if (this.scene._savedHdriMap) {
                    this.scene.environment = this.scene._savedHdriMap;
                }
            } else {
                if (camConfig.type === "perspective") {
                    this.scene.userData.flatcamera = false;
                }

                if (this.scene._savedHdriMap) {
                    this.scene.background = this.scene._savedHdriMap;
                    this.scene.environment = this.scene._savedHdriMap;
                }

                let fov = camConfig.fov || window.defaults?.camera?.fov || 45;
                this.camera = new THREE.PerspectiveCamera(fov, window.innerWidth / window.innerHeight, 0.1, 10000);
            }

            this.camera.position.set(camConfig.pos.x, camConfig.pos.y, camConfig.pos.z);
            this.camera.name = camConfig.name || "Default Camera";

            document.querySelector("#current-camera .text").innerText = this.camera.name;
            document.querySelector("#current-camera .pos").innerText = camConfig.pos.x + ", " + camConfig.pos.y + ", " + camConfig.pos.z;
            this.camera.updateProjectionMatrix();

            if (typeof this.controls !== "undefined" && this.controls) {
                this.camera.lookAt(this.controls.target);
                this.controls.object = this.camera;
                this.controls.update();
            } else {
                this.camera.lookAt(0, 0, 0);
            }
        }
    }

    onWindowResize() {
        if (this.scene.userData.flatcamera) {
            this.camera.left = window.innerWidth / -2;
            this.camera.right = window.innerWidth / 2;
            this.camera.top = window.innerHeight / 2;
            this.camera.bottom = window.innerHeight / -2;
            this.camera.zoom = 2;
        } else {
            this.camera.aspect = window.innerWidth / window.innerHeight;
        }

        this.transformControls.size = 0.75;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
    }
}

function SetManager() {
    const loading_manager = new THREE.LoadingManager();

    loading_manager.onProgress = (url, loaded, total) => {
        let progress = Math.round((loaded / total) * 100);
        console.log(`Loading ${url.split('/').pop()} from ${url.split('/')[2]}, ${loaded} / ${total} files (${progress}%).`);
    }

    loading_manager.onLoad = function() {
        console.log('finished');
    }

    return loading_manager;
}

window.update_camera = Experience.update_camera;

export { Experience, THREE, SetManager };