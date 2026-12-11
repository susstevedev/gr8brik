import { metadata } from './metadata.js';
import { AppStatus } from "./appStatus.js";
import { tooltip } from './tooltip.js';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';

/* decal functions */

class Decalify {
    constructor(scene, camera, three, renderer) {
        this.camera = camera;
        this.THREE = three;
        this.URL = metadata.urls.start;

        this.size = new three.Vector3(20, 20, 40);
        this.selection = null;
        this.proxyHelper = null;
        this.active = { texture: null, mesh: null };

        this.image_name = null;
        this.image_ref = null;

        this.transformControls = new TransformControls(this.camera, renderer.domElement);
        scene.add(this.transformControls.getHelper());

        this.setup_transform_events();
        this.setup_hotkeys();
    }

    popup_toggle() {
        const popup = document.getElementById('decal-popup');
        if (popup) {
            popup.style.display = popup.style.display === 'block' ? 'none' : 'block';
        }
    }

    init_ui() {
        this.popup_toggle();
        const image_input = document.querySelector('#upload-part-decal--file');
        const image_save = document.querySelector('#upload-part-decal--submit');

        if (image_input && !image_input.dataset.listenerAttached) {
            image_input.dataset.listenerAttached = "true";
            image_save.addEventListener('click', () => { this.handle_file_upload(image_input) });
        }

        this.selection = [...multiSelectedObject][0] || selectionGroup.children[0] || null;
    }

    handle_file_upload(input) {
        this.cancel_session();

        const file = input.files[0];
        if (!file) {
            tooltip('No file selected');
            return;
        }

        if (!this.selection) {
            tooltip('Select a part first');
            return;
        }

        this.image_ref = document.querySelector('#upload-part-decal--ref').value || makeid(8);
        this.image_name = document.querySelector('#upload-part-decal--name').value || 'Unnamed part';

        const textureLoader = new this.THREE.TextureLoader();
        const imageURL = URL.createObjectURL(file);

        textureLoader.load(imageURL, (texture) => {
            texture.colorSpace = this.THREE.SRGBColorSpace;
            this.active.texture = texture;
            this.start_decal_session();
        });
    }

    // Source - https://stackoverflow.com/a/18650249
    // Posted by Arun Killu, modified by community. See post 'Timeline' for change history
    // Retrieved 2026-09-22, License - CC BY-SA 4.0
    async toB64(blobUrl) {
        let res = await fetch(blobUrl);
        let blob = await res.blob();
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.readAsDataURL(blob);
            reader.onloadend = () => resolve(reader.result);
            reader.onerror = (error) => reject(error);
        });
    }

    start_decal_session() {
        if (!this.selection || !this.active.texture) {
            return;
        }

        this.popup_toggle();
        tooltip('You can now ajust the texture on the object');
        AppStatus.set(AppStatus.TEXTUREEDIT)

        const helperGeo = new this.THREE.BoxGeometry(this.size.x, this.size.y, this.size.z);
        const helperMat = new this.THREE.MeshBasicMaterial({
            color: 0x00ff00,
            wireframe: true,
            transparent: true,
            opacity: 0.4,
            depthTest: false
        });

        this.proxyHelper = new this.THREE.Mesh(helperGeo, helperMat);
        const boundingBox = new this.THREE.Box3().setFromObject(this.selection);
        boundingBox.getCenter(this.proxyHelper.position);

        scene.add(this.proxyHelper);
        this.transformControls.attach(this.proxyHelper);
        this.transformControls.setMode('translate');
        this.update_projection();
    }

    setup_transform_events() {
        this.transformControls.addEventListener('change', () => {
            if (this.proxyHelper && this.active.texture) {
                this.update_projection();
            }
        });

        this.transformControls.addEventListener('mouseDown', function () {
            if(window.controls) {
                window.controls.enabled = false;
            }
        });

        this.transformControls.addEventListener('mouseUp', function () {
            if(window.controls) {
                window.controls.enabled = true;
            }
        });
    }

    setup_hotkeys() {
        window.addEventListener('keydown', (e) => {
            if (!this.transformControls.object || !e.shiftKey) {
                return;
            }

            switch (e.key.toLowerCase()) {
                case 't': this.transformControls.setMode('translate'); break;
                case 'r': this.transformControls.setMode('rotate'); break;
                case 's': this.transformControls.setMode('scale'); break;
                case 'escape': this.cancel_session(); break;
                case 'enter': this.bake(); break;
            }
        });
    }

    update_projection() {
        if (!this.selection || !this.proxyHelper || !this.active.texture) {
            return;
        }

        if (this.active.mesh) {
            scene.remove(this.active.mesh);
            this.active.mesh.geometry.dispose();
        }

        const position = this.proxyHelper.position.clone();
        const orientation = this.proxyHelper.rotation.clone();

        const size = new this.THREE.Vector3(
            this.size.x * this.proxyHelper.scale.x,
            this.size.y * this.proxyHelper.scale.y,
            this.size.z * this.proxyHelper.scale.z
        );

        const targetTarget = this.selection.geometry ? this.selection : this.prep(this.selection);
        if (!targetTarget) {
            return;
        }

        const decalGeometry = new DecalGeometry(targetTarget, position, orientation, size);
        const decalMaterial = new this.THREE.MeshBasicMaterial({
            map: this.active.texture,
            transparent: true,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -4
        });

        this.active.mesh = new this.THREE.Mesh(decalGeometry, decalMaterial);
        this.active.mesh.updateMatrixWorld(true);
        this.proxyHelper.updateMatrixWorld(true);
        scene.add(this.active.mesh);
        scene.updateMatrixWorld(true);
    }

    async bake() {
        if (!this.active.mesh || !this.active.texture) {
            return;
        }

        if(!_UserAuth.is_logged_in()) {
            tooltip('Login to save custom parts');
            return;
        }

        const decal = this.active.mesh;
        const texture = this.active.texture;
        decal.material = decal.material.clone();
        const obj = this.selection;
        const textureImg = texture.image;

        let obj_color = null;
        if(obj?.material && Array.isArray(obj.material)) {
            let main_mat_index = obj?.userData?.mainMat?.index || 1;
            obj_color = obj.material[main_mat_index].userData.colorcode || 4;
        } else if(obj?.material && obj?.material?.userData && obj?.material?.userData?.colorcode) {
            obj_color = obj.material.userData.colorcode || 4;
        } else {
            obj_color = 4;
        }

        this.selection.updateMatrixWorld(true);
        this.proxyHelper.updateMatrixWorld(true);

        const matrixW = this.proxyHelper.matrixWorld.clone();
        const objectInverse = new this.THREE.Matrix4().copy(this.selection.matrixWorld).invert();
        const localMatrix = new this.THREE.Matrix4().multiplyMatrices(objectInverse, this.proxyHelper.matrixWorld);

        if (!textureImg) {
            tooltip("Texture image is missing");
            return;
        }

        let canvas = document.createElement('canvas');
        canvas.width = textureImg.width || textureImg.videoWidth || textureImg.naturalWidth;
        canvas.height = textureImg.height || textureImg.videoHeight || textureImg.naturalHeight;

        let ctx = canvas.getContext('2d');
        ctx.drawImage(textureImg, 0, 0);
        let b64_str = canvas.toDataURL('image/png');

        if(!b64_str) {
            tooltip("Texture base64 failed to generate");
            return;
        }

        obj.attach(decal);
        obj.userData.isTexture = true;

        const decalData = {
            reference: this.image_ref,
            name: this.image_name,
            ldraw: obj.userData.ldraw.replace("parts/", ""),
            color: obj_color ?? 15,
            texture: {
                url: b64_str,
                thumbnail: this.capture(obj),
            },
            matrix: {
                world: matrixW.toArray(),
                local: localMatrix.toArray(),
                size: [
                    this.size.x * this.proxyHelper.scale.x,
                    this.size.y * this.proxyHelper.scale.y,
                    this.size.z * this.proxyHelper.scale.z
                ],
            },
        };

        const upload = await this.upload(decalData);
        if (!upload) {
            return;
        }

        if(upload.success === true) {
            obj.userData.textureID = upload.id;
            obj.userData.textureObj = decalData;

            this.cancel_session();
            tooltip('Decal successfully baked onto part');
        } else if(upload.message) {
            tooltip(upload.message);
            console.error(upload.message);
        }

        return;
    }

    upload(decalData) {
        decalData.upload = true;

        return fetch(this.URL + "/ajax/custompartsv2", {
            method: "PUT",
            credentials: "include",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(decalData)
        })
        .then(res => res.json())
        .catch(err => {
            tooltip("An unknown error occurred.");
            console.error(err);
            return false;
        });
    }

    capture(obj) {
        let thumb = new this.THREE.Scene();
        thumb.background = null;
        let count = 0;

        if (obj?.isMesh && obj?.userData.ldraw && !obj?.isTransformControls) {
            let cloned = obj.clone();
            if (cloned) {
                thumb.add(cloned);

                let box = new this.THREE.Box3().setFromObject(cloned);
                let center = new this.THREE.Vector3();
                let size = new this.THREE.Vector3();

                box.getCenter(center);
                box.getSize(size);

                cloned.position.sub(center);
                cloned.rotation.setFromQuaternion(cloned.quaternion);

                let radius = box.getBoundingSphere(new this.THREE.Sphere()).radius;
                this.targetCameraDistance = radius * 2.5;

                count++;
            }
        }

        if (count === 0) {
            console.warn("Scene is empty");
            return null;
        }

        let distance = this.targetCameraDistance || 256;
        let capture_height = 256;
        let capture_width = 256;

        let light2 = new this.THREE.DirectionalLight(0xffffff, 2);
        light2.position.set(distance, distance, distance);
        thumb.add(light2);

        let ambient2 = new this.THREE.AmbientLight(0xdddddd, 1);
        thumb.add(ambient2);

        let camera2 = new this.THREE.PerspectiveCamera(45, capture_width / capture_height, 0.1, 10000);
        camera2.position.set(distance * 0.7, distance * 0.7, distance * 0.7); 
        camera2.lookAt(0, 0, 0); 
        camera2.aspect = capture_width / capture_height;
        camera2.updateProjectionMatrix();

        let tempRenderer = new this.THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
        tempRenderer.setClearColor(0x000000, 0);
        tempRenderer.setPixelRatio(1);
        tempRenderer.setSize(capture_width, capture_height);

        tempRenderer.render(thumb, camera2);
        let thumbnail = tempRenderer.domElement.toDataURL("image/webp");

        tempRenderer.dispose();
        thumb.clear();

        return thumbnail;
    }

    cancel_session() {
        this.transformControls.detach();

        if (this.proxyHelper) {
            scene.remove(this.proxyHelper);
            this.proxyHelper.geometry.dispose();
            this.proxyHelper = null;
        }

        if(this.active.mesh) {
            scene.remove(this.active.mesh);
            this.active.mesh.geometry.dispose();
        }

        this.active.mesh = null;
        this.active.texture = null;
        AppStatus.set(AppStatus.EDIT)
    }

    prep(group) {
        const geos = [];
        group.updateMatrixWorld(true);

        group.traverse((node) => {
            if (node.isMesh && !node.isLine && node.geometry) {
                const tempgeo = node.geometry.clone();
                tempgeo.applyMatrix4(node.matrixWorld);
                geos.push(tempgeo);
            }
        });

        if (geos.length === 0) {
            return null;
        }

        const targetGeo = BufferGeometryUtils.mergeGeometries(geos);
        const targetMesh = new this.THREE.Mesh(targetGeo);
        targetMesh.matrixAutoUpdate = false;
        targetMesh.matrixWorld.identity();

        return targetMesh;
    }
}

export { Decalify };