/**
The mess that runs the entire modeler 
Credits: susstevedev, the_an0nym
*/

/**
This code follows the MIT License

Copyright (c) 2023-2026 The Gr8brik Team

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/

/**
 * This program needs multiple reforms before the exit from beta:
 * - Move most functions to classes
 * - Move said classes to new files
 * 
 * A good example of a "perfect" ThreeJS application is the ThreeJS editor
 * I have always respected it; sadly not enough to build my applications around a similar stucture
 */

window.addEventListener('beforeunload', function (e) {
    e.preventDefault();
    e.returnValue = '';
});

// new imports
import { Experience, THREE, SetManager } from "./modules/appInit.js";
import { updateSceneData } from "./modules/updatescenedata.js";
import { applyTransparent, applyHdri, applyDark } from "./modules/uiExports.js";
import { metadata } from "./modules/metadata.js";
import { AppStatus } from "./modules/appStatus.js";
import { tooltip, tooltipAlert } from './modules/tooltip.js';
import { settings, defaults, readSettings, saveSettings, setDefaultSettings, clearSettings, validateSettings, mergeConfig } from "./settings.js";
import { ldrawColors, picker, setColor, getColor, updatecolorelement } from "./color.js";
import { filter_objects_peices, clone_mesh_clean, makeid, capture, isDark, getCookie } from './modules/objectutils.js';
import { ModelExports } from './modules/exportcreation.js';
import { Decalify } from './modules/decalify.js';
import { stateHistoryManager } from './modules/statehistory.js';
import { search_display_partui } from './modules/displayparts.js';
import { SceneGraph } from './modules/scenegraph.js';
import { grid_lines, imagePlane, planeTexture, GridClass, snapToGrid } from './modules/grid.js';
import { UserAuth, fromCloud } from './modules/userauth.js';
import { autosave, read_autosave, clear_autosave } from "./modules/autosave.js";
import { deletePart, getPartByUUID } from './modules/partMutations.js';
import { Cache } from './modules/cache.js';

window.metadata = metadata, window.settings = settings, window.defaults = defaults;

// globals
let animationFrameId = null, camera = null, scene = null, renderer = null, controls = null, transformControls = null, directional_lighting = null, ambient_lighting = null, ldraw_loader = null, loading_manager = null, partMat = null, partMatrixWorld = null, partRotation = null, partPosition = null, selectedObject = null, multiSelectedObject = null, selectionGroup = null, selectedMap = null, selectedExport = null;

let start_url = null, gh_base_url = null, DEFAULT_TITLE = null, show_import_animation = true, ldraw_path = null, ldraw_icon_path = null, blockGroups = [];
window.version = null, window.scenegraph = null, window.currentUser = null, window.debug = false, window.blockGroups = blockGroups;

//settings.js is supposed to do this but whatever #okay
let appConfig = metadata ?? {};
mergeConfig(window.settings, window.defaults);

window.version = appConfig.version;
window.debug = appConfig.debug;
start_url = appConfig.urls.start;
gh_base_url = appConfig.urls.gh_base;
ldraw_path = appConfig.ldraw.parts_path;
ldraw_icon_path = appConfig.ldraw.icon_path;
DEFAULT_TITLE = `Modeler - ${appConfig.name}`;

AppStatus.set(AppStatus.EDIT);
console.info('Gr8brik ' + window.version);

// user login functions
window._UserAuth = new UserAuth(start_url);
await _UserAuth.login();
_UserAuth.getWarnStatus();
window.currentUser = _UserAuth.currentUserObj;

window.GlobalEnv = new Experience();

let displayed_parts = [];
let cached_parts = {};

function loadCategory() {
    let filter_elm = document.getElementById('part-type-filter');

    fetch(`${gh_base_url}part_lists/index.json`)
        .then(res => res.json())
        .then(data => {
            data.categories.forEach(cat => {
                const option = document.createElement('option');
                option.value = cat.file;
                option.textContent = cat.name;

                if (cat.file === 'brick.json') {
                    option.selected = true;
                    loadParts('brick.json');
                }

                filter_elm.appendChild(option);
            });

            const custom_option = document.createElement('option');
            custom_option.value = 'custom';
            custom_option.textContent = 'User custom parts';

            filter_elm.appendChild(custom_option);
        })
        .catch(err => {
            console.error('error loading categories ', err);
            tooltip('Failed to load categories');
        });
}
loadCategory();

// load parts from url
function loadParts(type) {
    console.log(`loading ${type} category`);
    let fetch_str;
    let custom = false;
    let dp = new search_display_partui(ldraw_icon_path);

    if (cached_parts[type]) {
        console.log(`${type} parts loaded from cache`);
        displayed_parts = cached_parts[type];
        dp.displayParts(displayed_parts, true);
        return;
    }

    if (type !== "custom") {
        fetch_str = fetch(gh_base_url + "part_lists/" + type)
    } else {
        fetch_str = fetch(start_url + "/ajax/custompartsv2", { method: "POST", credentials: 'include', headers: { "Content-Type": "application/json" }, body: JSON.stringify({all: true}) })
        custom = true;
    }

    fetch_str
        .then(res => res.json())
        .then(data => {
            displayed_parts = data;
            if(!custom) {
                cached_parts[type] = data;
            }
            dp.displayParts(displayed_parts, true, custom);
        })
        .catch(err => {
            console.error(err);
        });
}

// NEWER search function
// Overall it's better and cleaner
// Will have bugs please report them if you can
function searchParts() {
    let searchbox = document.getElementById("search-parts");
    let value = searchbox.value.toLowerCase().replace(/\s+/g, " ").trim();
    let items = displayed_parts;
    let matchedItems = [];
    let queryTokens = value.toLowerCase().trim().split(/\s+/).filter(Boolean);

    for (let i = 0; i < items.length; i++) {
        let item = items[i];

        let title_txt = (item.name || "").toLowerCase();
        let num = (item.file || "").toLowerCase();
        let match = queryTokens.every(token => title_txt.includes(token) || num.includes(token));

        if (match) {
            matchedItems.push(item);
        }
    }

    let dp = new search_display_partui(ldraw_icon_path);
    dp.displayParts(matchedItems, true);
}

document.getElementById("search-parts").addEventListener("keyup", function (event) {
    if (event.key === "Enter") {
        searchParts();
    }
});

document.getElementById("search-submit").addEventListener("click", function (event) {
    searchParts();
});

// add a new part
document.getElementById("part-library").addEventListener("click", function (e) {
    if(AppStatus.get() !== AppStatus.EDIT) {
        return;
    }

    const span = e.target.closest("span");
    if (!span) {
        return;
    }

    const selectedPart = span.getAttribute("value");
    if (!selectedPart) {
        return;
    }

    const original_img = span.querySelector('img').getAttribute("src");
    span.querySelector('img').setAttribute("src", "img/load.gif");

    let partJson = {
        "id": selectedPart,
        "ldraw": selectedPart,
        'materials': [
            {
                'id': selectedPart,
                'colorcode': getColor(),
                "textureID": span.getAttribute("textureID"),
                "opacity": 1,
            },
        ],
        'matrixw': {},
    };

    let pmanager = new PartManager();
    pmanager.addPart(partJson, span, original_img, null, null);
});

// list for items that are already in the scene
document.querySelector("#scene-graph").addEventListener("click", function (e) {
    if (e.target.matches(".scene-block-item")) {
        const id = e.target.getAttribute("data-id");
        const obj = GlobalEnv.scene.getObjectByProperty('uuid', id);

        if (obj) {
            selector.selectObject(obj);
            tooltip('Part selected');
        }
    }
});

// save creation
document.getElementById("download-json").addEventListener("click", function () {
    if (multiSelectedObject) {
        selector.clearSelection();
    }

    const sceneJSON = generateSceneJSON();
    if (sceneJSON) {
        autosave();
        if (!_UserAuth.is_logged_in()) {
            this.disabled = true;
            this.classList.add('btn-disabled');
            tooltip('Login to save creation to server');
            return;
        }

        let params = new URLSearchParams(window.location.search);
        let build_id = params.get("creId");

        const name = document.querySelector("#save-popup input[name='name']").value.trim();
        const desc = document.querySelector("#save-popup textarea[name='desc']").value.trim();
        const visible = document.querySelector('input[name="visible"]:checked');
        const can_edit = document.querySelector('input[name="can_edit"]').checked;
        const enable_comments = document.querySelector('input[name="enable_comments"]').checked;
        const screenshot = capture(GlobalEnv.scene, GlobalEnv.camera, THREE);

        this.innerHTML = `<i class="fa fa-spinner fa-spin" aria-hidden="true"></i>`;

        fetch(start_url + "/ajax/v2/creations", {
            method: "POST",
            credentials: 'include',
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                save_build_v2: true,
                build_id: build_id,
                creation: sceneJSON,
                name,
                desc,
                screenshot,
                visibility: visible.value,
                can_edit,
                enable_comments,
            })
        })
            .then(res => res.json())
            .then(response => {
                if (response.success) {
                    this.innerText = "Save Creation as a copy";
                    params.set("creId", response.creation.id);
                    window.history.pushState(null, '', window.location.pathname + '?' + params.toString());

                    //save model success
                    document.querySelector("#just-have-saved-popup form").reset();
                    document.querySelector("#save-popup").style.display = "none";
                    document.querySelector("#just-have-saved-popup").style.display = "block";
                    document.querySelector("#just-have-saved-popup #name").innerText = response.creation.name;
                    document.querySelector("#just-have-saved-popup #success-message").innerText = response.message;

                    if(response.creation.visibility !== 'private') {
                        document.querySelector("#just-have-saved-popup #link-share").innerText = start_url + response.creation.url;
                        document.querySelector("#just-have-saved-popup #link-view").href = start_url + response.creation.url;
                    } else {
                        document.querySelector("#just-have-saved-popup #link-share").innerText = "Creation is not public, cannot be shared";
                        document.querySelector("#just-have-saved-popup #link-view").href = window.location.pathname + '?' + params.toString();
                    }

                    document.querySelector("#just-have-saved-popup #link-edit").href = start_url + response.creation.url_edit;
                    document.querySelector("#just-have-saved-popup #link-profile").href = start_url + "/user/" + response.user.id;
                } else if (response.error) {
                    console.error(response.error);
                    document.querySelector("#save-popup .form-error").style.display = 'block';
                    document.querySelector("#save-popup .form-error").innerHTML = response.error;
                    this.innerText = "Save Creation";
                }
            })
            .catch(async err => {
                console.log(err);
                tooltip(err);
                this.innerText = "Save Creation";
            });
    } else {
        tooltip('Problem while generating scene');
    }
});

//login
document.getElementById("login-complete").addEventListener("click", function () {
    const _UserAuth = new UserAuth(start_url);

    if (_UserAuth.is_logged_in()) {
        return;
    }

    const mail = document.querySelector("#login-popup input[name='mail']").value.trim();
    const pwd = document.querySelector("#login-popup input[name='pwd']").value.trim();

    this.innerHTML = `<i class="fa fa-spinner fa-spin" aria-hidden="true"></i>`;

    fetch(start_url + "/ajax/auth.php", {
        credentials: 'include',
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
            login: true,
            mail: mail,
            pwd: pwd,
            remember: true
        })
    })
        .then(res => res.json())
        .then(response => {
            this.innerText = "Login";
            if (response.success === true) {
                document.querySelector("#login-popup").style.display = 'none';
                _UserAuth.login();
            } else {
                if (response.error) {
                    console.error(response.error);
                    tooltip(response.error);
                }
            }
        })
        .catch(async err => {
            try {
                const res = await err.response.json();
                tooltip(res.error);
                console.error(res.error);
            } catch {
                tooltip("An unknown error occurred");
            }
            this.innerText = "Login";
        });
});

// import modal
document.getElementById("import-finish").addEventListener("click", function () {
    const format = document.getElementById("import-format").value;
    const checkbox = document.querySelector('#import-popup-form [name="open"]');
    let open_creation = false;
    let cloud = new fromCloud(start_url, _UserAuth);

    if (checkbox.checked) {
        open_creation = true;
    }

    document.getElementById("import-popup").style.display = 'none';

    switch (format) {
        case "cloud":
            cloud.get_user_creations(open_creation);
            break;
        case "cloud2":
            let model_id = document.getElementById('import-url').value.split('/').pop();
            loadJSONFromCloud(model_id, open_creation);
            break;
        case "three":
            document.getElementById("cre-import-three").click();
            break;
        case "json":
            document.getElementById("cre-import").click();
            break;
        case "oldjson":
            document.getElementById("cre-import-legacy").click();
            break;
        case "gr8z":
            document.getElementById("cre-import-gr8z").click();
            break;
        case "ldr":
            document.getElementById("cre-import-ldr").click();
            break;
        default:
            tooltip('Invalid import option')
            break;
    }
});

// export model
document.getElementById("export-finish").addEventListener("click", function () {
    if (!_UserAuth.is_logged_in()) {
        alert('Not authenticated');
        return;
    }

    if (multiSelectedObject) {
        selector.clearSelection();
    }

    const jszip = new JSZip();
    selectedExport = document.getElementById("export-format").value;
    let exportclass = new ModelExports(GlobalEnv.scene, start_url, THREE, jszip, GlobalEnv.camera);

    switch (selectedExport) {
        case "three":
            exportclass.threeJson();
            break;
        case "json":
            exportclass.gr8brikItselfYeahBitch(true);
            break;
        case "gr8":
            exportclass.gr8brikItselfYeahBitch(false);
            break;
        case "gr8z":
            exportclass.zippedGr8();
            break;
        case "lxf":
            exportclass.lxf();
            break;
        case "mpd":
            exportclass.mpd("creation");
            break;
        case "glb":
            exportclass.glb();
            break;
        case "obj":
            exportclass.obj();
            break;
        default:
            tooltip('Invalid import option')
            break;
    }
});

document.getElementById("part-type-filter").addEventListener("change", function () {
    loadParts(this.value);
});

document.getElementById("clear-scene").addEventListener("click", function () {
    if (confirm("Are you sure you want to proceed? Doing so will clear your current scene.")) {
        GlobalEnv.wipe_scene();
    };
});

document.getElementById("clear_autosave").addEventListener("click", function () {
    clear_autosave();
});

document.querySelectorAll(".read_autosave").forEach(elm => {
    elm.addEventListener("click", function () {
        read_autosave();
    });
});

document.getElementById("duplicate-part").addEventListener("click", function () {
    if (multiSelectedObject) {
        let obj = duplicatePart();
        GlobalEnv.scene.add(obj);
        statehistory.saveState();
    }
});

document.getElementById("make-group").addEventListener("click", function () {
    if (multiSelectedObject) {
        groupParts(multiSelectedObject);
    }
});

document.getElementById("delete-block").addEventListener("click", function () {
    deletePart(getPartByUUID());
});

document.getElementById("takeScreenshot").addEventListener("click", function () {
    let url = capture(GlobalEnv.scene, GlobalEnv.camera, THREE);
    let date = new Date();
    let a = document.createElement("a");

    a.href = url;
    a.download = `creation-screenshot-${date}.webp`;
    a.click();
});

//wheel navigation
document.querySelectorAll('.nav-arrow').forEach(btn => {
    btn.addEventListener('click', (event) => {
        let direction = event.currentTarget.id;
        let azimuth = GlobalEnv.controls.getAzimuthalAngle();
        let polar = GlobalEnv.controls.getPolarAngle();
        let step = 0.15;

        if (direction === 'nav-left') {
            setcamangle(azimuth - step, polar);
        } else if (direction === 'nav-right') {
            setcamangle(azimuth + step, polar);
        } else if (direction === 'nav-up') {
            setcamangle(azimuth, polar - step);
        } else if (direction === 'nav-down') {
            setcamangle(azimuth, polar + step);
        } else if (direction === 'nav-cam-reset') {
            GlobalEnv.controls.reset();
        } else {
            console.warn('invalid angle');
        }

    });
});

function setcamangle(anglehor, anglever) {
    let controls = new Experience().controls;
    let camera = new Experience().camera;
    let target = controls.target;

    let dx = camera.position.x - target.x;
    let dy = camera.position.y - target.y;
    let dz = camera.position.z - target.z;

    let radius = Math.sqrt(dx * dx + dy * dy + dz * dz);
    let clampedpolar = Math.max(0.01, Math.min(Math.PI - 0.01, anglever));

    let nx = target.x + radius * Math.sin(clampedpolar) * Math.sin(anglehor);
    let ny = target.y + radius * Math.cos(clampedpolar);
    let nz = target.z + radius * Math.sin(clampedpolar) * Math.cos(anglehor);

    camera.position.set(nx, ny, nz);
    controls.update();
}

document.getElementById("cre-import").addEventListener("change", function (event) {
    let file = event.target.files[0];
    if (!file) {
        console.error("No file selected");
        tooltip("No file selected.");
        return;
    }

    const reader = new FileReader();
    reader.onload = function (e) {
        try {
            const jsonData = JSON.parse(e.target.result);
            loadSceneFromJSON(jsonData);
        } catch (err) {
            tooltip("Invalid JSON file.");
            console.error(err);
        }
        event.target.value = "";
    };
    reader.readAsText(file);
});

document.getElementById("cre-import-legacy").addEventListener("change", function (event) {
    let file = event.target.files[0];
    if (!file) {
        console.error("No file selected");
        tooltip("No file selected.");
        return;
    }

    const reader = new FileReader();
    reader.onload = function (e) {
        try {
            const jsonData = JSON.parse(e.target.result);
            loadLegacyJSON(jsonData);
        } catch (err) {
            tooltip("Invalid legacy JSON file.");
            console.error(err);
        }
        event.target.value = "";
    };
    reader.readAsText(file);
});

function loadJSONFromCloud(model, open = true) {
    try {
        fetch(`${start_url}/ajax/creationFile?queryFile=true&id=${model}`, {
            credentials: "include",
            method: "GET"
        })
        .then(res => res.json())
        .then(data => {
            if (data === null) {
                tooltip('Empty creation');
                return;
            }

            if (data) {
                tooltip(`Importing creation ${data.name}`);

                let params = new URLSearchParams(window.location.search);
                let modelLegacy = data.legacy;

                if(open === true) {
                    GlobalEnv.wipe_scene();
                    params.set("creId", model);
                    window.history.pushState(null, '', window.location.pathname + '?' + params.toString());
                    if(data.camera) {
                        if(data.camera.x && data.camera.y && data.camera.z) {
                            camera.position.x = data.camera.x || 250;
                            camera.position.y = data.camera.y || 250;
                            camera.position.z = data.camera.z || 250;
                        }
                    }
                }

                if(modelLegacy) {
                    loadLegacyJSON(data);
                } else {
                    loadSceneFromJSON(data);
                }
            }
        });
    } catch(error) {
        tooltip(error);
        return;
    }
};

document.getElementById("cre-import-gr8z").addEventListener("change", function (event) {
    let file = event.target.files[0];
    if (!file) {
        console.error("No file selected");
        tooltip("No file selected.");
        return;
    }

    try {
        let zip = new JSZip();
        zip.loadAsync(file).then(function (zip) {
            let creation = zip.file("creation.gr8").async("string") ?? zip.file("creation.json").async("string");

            creation.then(function (data) {
                setTimeout(() => {
                    console.log(data);
                    let jsonData = JSON.parse(data);
                    loadSceneFromJSON(jsonData);
                }, 250);
            });
        });
    } catch (err) {
        tooltip("Invalid JSON file.");
        console.error(err);
    }
    event.target.value = "";
});

document.getElementById("cre-import-ldr").addEventListener("change", function (event) {
    let file = event.target.files[0];
    if (!file) {
        console.error("No file selected");
        return;
    }

    let filename = file.name || "Unnamed project";
    const reader = new FileReader();
    let modal = new importModal();

    reader.onprogress = function (xhr) {
        if (show_import_animation === true && xhr.lengthComputable) {
            modal.show();
            let progress = (xhr.loaded / xhr.total) * 100;
            document.getElementById('ui-loading-file-percentile').textContent = `${progress}%`;
        }
    };

    reader.onload = function (e) {
        try {
            if (show_import_animation === true) {
                modal.managerInit();
            }

            window.ldraw_loader.parse(e.target.result, async function (creation) {
                GlobalEnv.scene.add(creation);

                const parts = [];
                creation.traverse((child) => {
                    if (!child.userData?.fileName) {
                        return;
                    }

                    let parent = child.parent;
                    let is_nested = false;

                    while (parent && parent !== creation) {
                        if (parent.userData?.fileName) {
                            is_nested = true;
                            break;
                        }
                        parent = parent.parent;
                    }

                    if (!is_nested) {
                        parts.push(child);
                    }
                });

                for (const part of parts) {
                    const mesh = part.getObjectByProperty("isMesh", true);
                    const mat = mesh ? (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) : null;

                    const partJson = {
                        id: part.userData.fileName,
                        ldraw: part.userData.fileName,
                        materials: [{
                            id: 0,
                            opacity: 1.0,
                            colorcode: mat?.userData?.code ?? 16,
                            textureID: null,
                        }],
                        matrixw: {}
                    };

                    let pmanager = new PartManager();
                    pmanager.addPartMaterials(part, partJson, partJson.materials, null, true);
                }

                document.title = filename + ' - ' + appConfig.title;
                modal.hide();
            });
        } catch (err) {
            console.error("parsing error: " + err);
            tooltip("An error happened while importing");
            modal.hide();
        }

        event.target.value = "";
    };

    reader.readAsText(file);
});

class importModal {
    show() {
        document.getElementById('scene').classList.add('hidden');
        document.getElementById('ui-loading-file').classList.add('show');
        document.getElementById('ui-loading-file-percentile').textContent = '0%';
    }

    managerInit() {
        let loading_manager_ldr = new THREE.LoadingManager();

        loading_manager_ldr.onProgress = function(url, loaded, total) {
            let progress = Math.round((loaded / total) * 100);
            document.getElementById('ui-loading-file-percentile').textContent = `Asset ${loaded} / ${total} - ${progress}%`;
        }

        window.ldraw_loader.manager = loading_manager_ldr;
    }

    hide() {
        document.getElementById('ui-loading-file-percentile').textContent = null;
        document.getElementById('scene').classList.remove('hidden');
        document.getElementById('ui-loading-file').classList.remove('show');

        window.ldraw_loader.manager = SetManager(); //reset manager
    }
}

async function loadSceneFromJSON(data, show_import_animation = true) {
    if (!data || !data.blocks || !Array.isArray(data.blocks)) {
        console.error("Invalid JSON data.");
        tooltip("Invalid JSON.");
        return;
    }

    let modal = new importModal();

    if (show_import_animation === true) {
        modal.show();
        modal.managerInit();
    }

    //legacy gr8brik colors
    const legacyColorPalette = {
        "C91A09": 4, // Bright Red
        "F8CC00": 14, // Bright Yellow
        "0020A0": 12, // Bright Blue
        "005700": 28, // Dark Green
        "FE8A18": 10, // Bright Orange
        "D941BB": 124, // Bright Violet / Dark Purple

        "000000": 0, // Black
        "FFFFFF": 15, // White
        "747371": 294, // Dark Stone Grey / Dark Bluish Grey
        "A3A2A4": 295, // Medium Stone Grey / Light Bluish Grey
        "958A73": 5, // Brick Yellow / Tan
        "6C5C4D": 8, // Dark Stone Grey / Dark Brown

        "812A00": 308, // Reddish Brown
        "5883C1": 23, // Medium Blue
        "4B974B": 37, // Sand Green
        "A52A2A": 59, // Dark Red
        "B36D2C": 38, // Dark Orange
        "FCB7BC": 223, // Bright Pink

        "60C0E0": 212, // Bright Light Blue
        "FBE696": 226, // Light Yellow
        "84B68D": 36, // Bright Green
        "92B28B": 335, // Bright Yellowish Green / Lime
        "002A5A": 26, // Dark Blue
        "DDDD22": 334, // Vibrant Yellow
    };

    let modelName = data?.metadata?.name || "Unnamed project";

    for (const block of data.blocks) {
        partPosition = block.position;
        partRotation = block.rotation;
        partMatrixWorld = null;
        let objname = block?.id || block?.ldraw;

        if (block.matrixw && Array.isArray(block.matrixw)) {
            block.matrixw = new THREE.Matrix4().fromArray(block.matrixw);
        } else if (block.matrixw && Array.isArray(block.matrixw.elements)) {
            block.matrixw = new THREE.Matrix4().fromArray(block.matrixw.elements);
        } else if (partPosition && partRotation) {
            const position = new THREE.Vector3(partPosition.x, partPosition.y, partPosition.z);
            const scale = new THREE.Vector3(1, 1, 1);

            const rotationEuler = new THREE.Euler(partRotation.x, partRotation.y, partRotation.z, 'XYZ');
            const quaternion = new THREE.Quaternion().setFromEuler(rotationEuler);

            block.matrixw = new THREE.Matrix4().compose(position, quaternion, scale);
        } else {
            throw new Error('Object ' + objname + ' is missing elements: matrixw or matrixw.elements (can also use traditional block.position and block.rotation');
        }

        if (Array.isArray(data.materials)) {
            block.materials = block.materials.map((matIdx, layerIdx) => {
                const mat = data.materials[matIdx];
                if (!mat) {
                    throw new Error(`Object ${objname} references missing material index: ${matIdx}`);
                }

                return {
                    id: layerIdx || objname,
                    name: mat.name,
                    obj: objname,
                    colorcode: mat.colorcode ?? 0,
                    textureID: mat.textureID ?? null,
                    textureObj: mat.textureObj ?? null,
                    opacity: mat.opacity
                };
            });
        } else if (Array.isArray(block.materials) && block.materials.length > 0 && typeof block.materials[0] === 'object') {
            block.materials = block.materials;
        } else if (block.color) {
            let colorhex = String(block.color).toUpperCase().trim();
            let colorcode = 0;

            if (colorhex in legacyColorPalette) {
                colorcode = legacyColorPalette[colorhex];
            }

            block.materials = [
                {
                    id: objname,
                    color: "#" + block.color,
                    colorcode: String(colorcode),
                    texturedata: null
                }
            ];
        } else {
            throw new Error('Object ' + objname + ' is missing elements: materials');
        }

        try {
            await new Promise((resolve, reject) => {
                let pmanager = new PartManager();
                pmanager.addPart(block, null, null, resolve, reject);
            });
        } catch (err) {
            console.warn(`Failed to add block: ${block.ldraw}`, err);
            tooltip(`Failed to load ${block.ldraw}`);
        }
    }
    document.title = modelName + ' - ' + appConfig.title;

    if (show_import_animation === true) {
        console.info("Creation imported.");
        tooltip("Creation imported.");
        modal.hide();
    }
    updateSceneData(GlobalEnv.scene, blockGroups);
}
window.loadSceneFromJSON = loadSceneFromJSON;

async function loadLegacyJSON(data) {
    if (!data) {
        console.error("Invalid legacy JSON data.");
        tooltip("Invalid JSON.");
        return;
    }

    let modal = new importModal();
    if (show_import_animation === true) {
        modal.show();
        modal.managerInit();
    }

    //legacy LEGACY colors (like, really old)
    const legacyLegacyColorPalette = {
        "#FF0000": 4, // Red
        "#F0E100": 14, // Yellow
        "#0011CF": 1, // Blue
        "#FF9800": 25, // Orange
        "#000000": 0, // Black
        "#FFFFFF": 15, // White
        "#652A0C": 6, // Reddish Brown
        "#00DE00": 10, // Bright Green
    };

    //legacy part types
    const legacyPartPalette = {
        "2X2": "3003",
        "4X2": "3001",
        "1X1": "3005",
        "2X1": "3004",
        "3X1": "3622",
        "3X2": "3002",
        "4X1": "3010",
    };

    let modelName = "Unnamed legacy project";

    for (const block of data) {
        let block2 = {};
        block2.matrixw = new THREE.Matrix4();
        block2.ldraw = null;
        console.log('loading');

        let partDim = block?.dimensions || null;
        partPosition = block?.intersect?.point;
        let objname = block?.intersect?.object?.object?.uuid || makeid(8);

        if (Array.isArray(block?.intersect?.object?.object?.matrix) && block.intersect.object.object.matrix.length === 16) {
            const partmatrix = new THREE.Matrix4().fromArray(block.intersect.object.object.matrix);
            const transformMatrix = new THREE.Matrix4().makeScale(1, 1, 1);

            partmatrix.premultiply(transformMatrix);
            block2.matrixw.copy(partmatrix);

            console.log("matrix:", block2.matrixw);
            console.log("is Matrix4:", block2.matrixw instanceof THREE.Matrix4);
        } else {
            throw new Error('Object ' + objname + ' is missing elements: matrix');
        }

        if (block?.color) {
            let colorhex = String(block.color).toUpperCase().trim();
            let colorcode = 0;

            if (colorhex in legacyLegacyColorPalette) {
                colorcode = legacyLegacyColorPalette[colorhex];
            }

            block2.materials = [
                {
                    'id': objname,
                    'colorcode': String(colorcode),
                    'texturedata': null
                }
            ];
        } else {
            throw new Error('Object ' + objname + ' is missing elements: color');
        }

        if(partDim) {
            let dim = partDim?.x + "x" + partDim.z;
            console.log(dim);
            let dim2 = String(dim).toUpperCase().trim();
            console.log(dim2);

            if (dim2 in legacyPartPalette) {
                let ldrawp = legacyPartPalette[dim2]
                block2.ldraw = ldrawp + '.dat';
            } else {
                continue;
            }
        } else {
            continue;
        }

        try {
            await new Promise((resolve, reject) => {
                let pmanager = new PartManager();
                pmanager.addPart(block2, null, null, resolve, reject);
            });
        } catch (err) {
            console.warn(`Failed to add block: ${block2.ldraw}`, err);
            tooltip(`Failed to load ${block2.ldraw}`);
        }
    }
    document.title = modelName + ' - ' + appConfig.title;

    if (show_import_animation === true) {
        console.log("Creation imported, and converted.");
        tooltip("Creation imported, and converted.");
        modal.hide();
    }
    updateSceneData(GlobalEnv.scene, blockGroups);
}

document.getElementById("cre-import-three").addEventListener("change", function (event) {
    let file = event.target.files[0];
    if (!file) {
        console.error("No file selected");
        tooltip("No file selected");
        return;
    }

    let reader = new FileReader();

    reader.onload = async function (e) {
        try {
            let zip = await JSZip.loadAsync(e.target.result);
            let jsonFile = zip.file("scene.json");

            if (!jsonFile) {
                throw new Error("scene.json not found inside the zip file");
            }

            let jsonString = await jsonFile.async("string");
            let data = JSON.parse(jsonString);
            let loader = new THREE.ObjectLoader();

            let object;

            if (multiSelectedObject) {
                selector.clearSelection();
            }

            if (!Array.isArray(data)) {
                if (data?.metadata?.type === "App" && data.scene) {
                    object = loader.parse(data.scene);
                    GlobalEnv.scene.add(object);
                } else if (data?.metadata?.type === "Scene") {
                    object = loader.parse(data);
                    GlobalEnv.scene.add(object);
                } else if (data?.metadata?.type === "Object") {
                    object = loader.parse(data);
                    GlobalEnv.scene.add(object);
                } else if (data?.metadata) {
                    object = loader.parse(data);
                    GlobalEnv.scene.add(object);
                } else {
                    throw new Error(`Unsupported JSON metadata type: ${data?.metadata?.type || 'Unknown'}`);
                }
            } else {
                data.forEach(function (item) {
                    if (item?.metadata) {
                        object = loader.parse(item);
                        GlobalEnv.scene.add(object);
                    }
                });
            }
        } catch (err) {
            tooltip(`error: ${err}`);
            console.error(err);
        }
        event.target.value = "";
        updateSceneData(GlobalEnv.scene, blockGroups);
    };
    reader.readAsArrayBuffer(file);
});

function toggleGlobalSnap() {
    if (GlobalEnv.scene.userData.noSnap === true) {
        GlobalEnv.scene.userData.noSnap = false;
    } else {
        GlobalEnv.scene.userData.noSnap = true;
    }
    GlobalEnv.scene.updateMatrixWorld(true);
    saveSettings();
}

document.getElementById("hide-welcome").addEventListener("change", function () {
    if (GlobalEnv.scene.userData.hideWelcome === true) {
        GlobalEnv.scene.userData.hideWelcome = false;
    } else {
        GlobalEnv.scene.userData.hideWelcome = true;
    }
    GlobalEnv.scene.updateMatrixWorld(true);
    saveSettings();
});

if (GlobalEnv.scene.userData.hideWelcome === true) {
    document.getElementById("welcome-popup").remove();
    document.getElementById("hide-welcome").setAttribute('checked', 'true');
}

document.getElementById("snapping-enable").addEventListener("change", function () {
    const snapping = this.checked;
    GlobalEnv.scene.userData.noSnap = snapping;
    toggleGlobalSnap();
});

// toggle smooth normals
document.getElementById("smooth-normals-enable").addEventListener("change", function () {
    window.ldraw_loader.smoothNormals = this.checked;

    GlobalEnv.scene.traverse((child) => {
        if (child.isMesh && child.userData.isBlock && child.geometry) {
            if (Array.isArray(child.material)) {
                child.material.forEach(mat => {
                    mat.flatShading = !window.ldraw_loader.smoothNormals;
                    mat.needsUpdate = true;
                });
            } else {
                child.material.flatShading = !window.ldraw_loader.smoothNormals;
                child.material.needsUpdate = true;
            }
        }
    });
    GlobalEnv.scene.updateMatrixWorld(true);
    saveSettings();
});

document.getElementById("display-lines-enable").addEventListener("change", function () {
    const displayLines = this.checked;
    GlobalEnv.scene.userData.displayLines = displayLines;

    GlobalEnv.scene.traverse((obj) => {
        if (obj.isLineSegments && obj.userData && obj.userData.ldr_line === true) {
            obj.visible = displayLines;
        }
    });

    GlobalEnv.scene.updateMatrixWorld(true);
    saveSettings();
});

document.getElementById("trans-enable").addEventListener("change", function () {
    const ui_trans = this.checked;
    GlobalEnv.scene.userData.ui_trans = ui_trans;

    applyTransparent(GlobalEnv.scene.userData.ui_trans);
});

document.getElementById("display-lines-grid").addEventListener("change", function () {
    if (this.checked) {
        GlobalEnv.scene.userData.grid_lines = true;
    } else {
        GlobalEnv.scene.userData.grid_lines = false;
    }

    if (grid_lines) {
        GlobalEnv.scene.remove(grid_lines);
    }

    let grid_class = new GridClass(THREE);
    grid_class.create();
    GlobalEnv.scene.updateMatrixWorld(true);
    saveSettings();
});

document.getElementById("hdr-enable").addEventListener("change", function () {
    const use_hdri = this.checked;
    GlobalEnv.scene.userData.use_hdri = use_hdri;

    document.getElementById("hdr-background-enable").disabled = !use_hdri;
    if (!use_hdri) {
        GlobalEnv.scene.userData.hdri_background = false;
        document.getElementById("hdr-background-enable").checked = false;
    }

    applyHdri(use_hdri, GlobalEnv.scene.userData.hdri_background);
});

document.getElementById("hdr-background-enable").addEventListener("change", function () {
    const hdri_background = this.checked;

    if (!GlobalEnv.scene.userData.use_hdri) {
        this.checked = false;
        GlobalEnv.scene.userData.hdri_background = false;
        tooltip('Please enable "HDRI lighting" to change the background');
        return;
    }

    GlobalEnv.scene.userData.hdri_background = hdri_background;
    applyHdri(GlobalEnv.scene.userData.use_hdri, GlobalEnv.scene.userData.hdri_background);
});

document.getElementById("gpu-enable").addEventListener("change", function () {
    const gpu = this.checked;
    GlobalEnv.scene.userData.use_webgpu = gpu;

    document.getElementById("gpu-enable").checked = gpu;
    saveSettings();
});

document.getElementById("export-fullscene-enable").addEventListener("change", function () {
    const export_full_scene = this.checked;
    GlobalEnv.scene.userData.export_full_scene = export_full_scene;

    GlobalEnv.scene.updateMatrixWorld(true);
    saveSettings();
});

document.getElementById("darkmode-enable").addEventListener("change", function () {
    const enabled = this.checked;
    GlobalEnv.scene.userData.darkmode = enabled;

    if (enabled) {
        document.cookie = "mode=dark; max-age=315360000; path=/";
    } else {
        document.cookie = "mode=light; max-age=315360000; path=/";
    }

    applyDark();
    GlobalEnv.scene.updateMatrixWorld(true);
    saveSettings();
});

document.querySelector('[data-testid=selected-hdri]').addEventListener("change", function () {
    window.settings.hdri_background = true;
    window.settings.hdris.selected = this.value;
    applyHdri(true, true);
});

window.statehistory = new stateHistoryManager(GlobalEnv.scene, GlobalEnv.camera);

function update_selected_map(obj) {
    const select = document.querySelector('#map-selector');
    select.replaceChildren(); 

    let targetIdx;
    let mats = [];
    let namemap = new Map(ldrawColors.map(c => [String(c.code), c.name]));

    if(!obj) return;

    obj.traverse((child) => {
        if (child.isMesh && child.material && child.userData && child.userData?.ldraw) {

            if (child.userData.mainMat !== undefined) {
                targetIdx = child.userData.mainMat.index;
            } else {
                targetIdx = 0;
            }

            if(Array.isArray(child.material)) {
                child.material.forEach(mat => {
                    mats.push(mat);
                });
            } else {
                mats.push(child.material);
            }

            mats.forEach(mat => {
                let colorcode = mat?.userData?.colorcode ?? 15;
                let colorname = `${mats.indexOf(mat)} - ${namemap.get(colorcode) || mat.name}`;
                let option = new Option(colorname, mats.indexOf(mat));

                if (mats.indexOf(mat) === targetIdx) {
                    option.selected = true;
                }

                select.add(option);
            });
        }
    });
}

document.querySelector('#map-selector').addEventListener("change", function () {
    selectedMap = document.querySelector('#map-selector').value;
});

function changeBlockColor(color) {
    if (!selectionGroup) {
        tooltip("No part selected");
        return;
    }

    let pmanager = new PartManager();

    selectionGroup.traverse((child) => {
        if (child.isMesh && child.material && child.userData && child.userData?.ldraw) {
            //array material
            if (Array.isArray(child.material)) {
                let targetIdx;
                if (selectedMap != null) {
                    if (child.material[selectedMap]) {
                        targetIdx = selectedMap;
                    } else {
                        selectedMap = null;
                        tooltip('Invalid multi color map selected');
                        return;
                    }
                } else {
                    if (child.userData.mainMat !== undefined) {
                        targetIdx = child.userData.mainMat.index;
                    } else {
                        targetIdx = 0;
                    }
                }

                const currentMat = child.material[targetIdx];
                if (currentMat && currentMat.color && !currentMat.map) {
                    let material = pmanager.createMaterial(color);

                    child.material[targetIdx] = material;
                    pmanager.loadDecal(child.userData.textureObj, child, false);

                    child.traverse((o) => {
                        if (o.isLineSegments && o.material && !Array.isArray(o.material) && o.material?.color) {
                            o.material.color.set(material.userData.edgecolor); 
                        } else if(o.isLineSegments && o.material && Array.isArray(o.material)) {
                            o.material.forEach(mat => {
                                if(mat?.color) {
                                    mat.color.set(material.userData.edgecolor);
                                }
                            });
                        }
                    });
                }

                selectedMap = null;

                //single material
            } else if (child.material.color) {
                let material = pmanager.createMaterial(color);

                child.traverse((o) => {
                    if (o.isLineSegments && o.material) {
                        o.material.color.set(material.userData.edgecolor); 
                    }
                });

                child.material = material;
                pmanager.loadDecal(child.userData.textureObj, child, false);
            }
            update_selected_map(child);
        }
    });

    updateSceneData(GlobalEnv.scene, blockGroups);
    updatecolorelement();
    statehistory.saveState(generateSceneJSON());

    let namemap = new Map(ldrawColors.map(c => [String(c.code), c.name]));
    let colorname = namemap.get(color) || color;

    tooltip(`Part color changed to ${colorname}`);
}
window.changeBlockColor = changeBlockColor;

document.getElementById('user-creations-wrapper').addEventListener('click', function(event) {
    let item = event.target.closest('.creation-card');

    if (item) {
        let model_id = item.getAttribute('data-id');
        let do_open = parseInt(item.getAttribute('data-doopen'));

        if (model_id) {
            loadJSONFromCloud(model_id, do_open);

            //cleans up the listed creations
            let elms = document.querySelector("#user-creations-wrapper").querySelectorAll(':not(template)');
            elms.forEach(e => { e.remove(); });

            document.querySelector("#user-creations-popup").style.display = "none";

            return;
        }
    }

    return false;
});

document.getElementById('user-creations-foward-button').addEventListener('click', function(event) {
    let cloud = new fromCloud(start_url, _UserAuth);
    let btn = document.getElementById('user-creations-foward-button');

    let open_model = parseInt(btn.getAttribute('data-doopen'));
    let page = parseInt(btn.getAttribute('data-nextpage'));

    if(page && open_model) {
        cloud.get_user_creations(open_model, page);
    }

    return;
});

/**
 * Class that will eventually host most of the part functions
 */
class PartManager {
    /*
    Helper to add parts to scene (should be pretty clear), but inside of the new PartManager class
    Main function for part data (eg, translation/rotation, materials) is now addPartMaterials()
    Which is called by addPart
    Like addBlockv2, but it takes JSON instead.

    Example:
    part, partColor, partMatrixW, span, original_img, part, null, null, null, null
    let partJson = {
        "ldraw": "3001.dat",
        "texturedata": null,
        "id": 67,
        'materials': [
            {
                "id": 67,
                "name": "Blue",
                'colorcode': 1,
                "texturedata": null,
                'opacity': 1,
            },
        ],
        'matrixw': {},
    };

    */
    async addPart(partJson, partSpan, originalPSImg, throwSuccess, throwError) {
        if (!window.ldraw_loader) {
            console.error('Bad Ldraw config');
            return;
        }

        let part = partJson.ldraw;
        partMat = partJson.materials;
        partMatrixWorld = partJson.matrixw;

        if (!part) {
            return;
        }

        if (!partMat) {
            return;
        }

        if (multiSelectedObject) {
            selector.clearSelection();
        }

        let cache = new Cache(ldraw_path);
        let text = await cache.get(serialize_part_name(part));

        window.ldraw_loader.parse(text, (loadedGroup) => {
            loadedGroup.userData.fileName = part;
            this.addPartMaterials(loadedGroup, partJson, partMat, partMatrixWorld, false);

            if (partSpan && partSpan !== null && partSpan !== undefined) {
                partSpan.querySelector('img').setAttribute("src", originalPSImg);
            }

            if (show_import_animation === true) {
                tooltip(`Added part ${serialize_part_name(part)}`);
            }

            if (typeof throwSuccess === "function") {
                throwSuccess();
            }
        }, undefined, function (error) {
            console.error(error);
            tooltip('Could not add this part to this scene');

            if (partSpan && partSpan !== null && partSpan !== undefined) {
                partSpan.querySelector('img').setAttribute("src", originalPSImg);
            }

            if (typeof throwError === "function") {
                throwError(error);
            }
        });
    }

    addPartMaterials(group, partJson, partMat, partMatrixWorld, partIsLdr = false) {
        if (!group) {
            console.error("Loaded group does not exist");
            return;
        }

        let exp = new Experience();
        let scene = exp.scene;

        let blockGroup = new THREE.Group();
        blockGroup.name = `ldgroup_${blockGroup.uuid}`;
        blockGroup.ldraw = partJson.ldraw;

        let display_lines = scene.userData.displayLines;

        group.traverse((child) => {
            if (child.isLineSegments && child.parent.isGroup) {
                child.userData.ldr_line = true;
                child.userData.parentLdraw = child.parent.userData.fileName;

                if (display_lines != true) {
                    child.visible = false;
                }

                return;
            }

            if (child.isMesh && !child.material.map && !child.isLineSegments && !Array.isArray(child.material)) {
                const geometry = child.geometry;

                if (!geometry.attributes.uv) {
                    partUVGen(geometry);
                }

                if (!Array.isArray(partMat)) {
                    let custommaterial = this.createLegacyMaterial(partMat);
                    if (custommaterial) {
                        child.material = custommaterial;
                    } else {
                        child.material = new THREE.MeshPhysicalMaterial({
                            color: new THREE.Color(partMat || "#ffffff")
                        });
                    }
                } else if (Array.isArray(partMat)) {
                    if (partMat.length < 2) {
                        let color = partMat[0]?.colorcode || 0;
                        let custommaterial = this.createMaterial(color);
                        if (custommaterial) {
                            child.material = custommaterial;
                            child.material.userData.colorcode = color;

                            child.traverse((o) => {
                                if (o.isLineSegments && o.material) {
                                    o.material.color.set(custommaterial.userData.edgecolor); 
                                }
                            });
                        } else {
                            child.material = new THREE.MeshPhysicalMaterial({
                                color: new THREE.Color(color)
                            });
                            child.material.userData.colorcode = 0;
                        }
                    }
                }

                child.userData.isBlock = true;
                child.userData.isTexture = false;
                child.userData.ldraw = child.parent.userData.fileName;
                child.userData.ldr_line = false;
            }

            if (child.material && child.material.map && child.isMesh && !child.isLineSegments) {
                child.userData.isBlock = true;
                child.userData.isTexture = true;
                child.userData.ldraw = child.parent.userData.fileName;
                child.userData.ldr_line = false;

                // main color uuid, for minifig textures
                if (Array.isArray(child.material)) {
                    child.material.forEach((mat, index) => {
                        var clonedMat = mat.clone();

                        clonedMat.name = child.material[index].name + '_' + makeid(5);
                        clonedMat.needsUpdate = true;
                        child.material[index] = clonedMat;

                        if (mat.name.includes("Main_Colour")) {
                            child.userData.mainMat = {
                                name: clonedMat.name,
                                index: index,
                            };
                        }

                        let targetCode = String(clonedMat?.userData?.code || 15);

                        if (partMat && Array.isArray(partMat)) {
                            let match = partMat.find(m => m.id === index);
                            if (match?.colorcode) {
                                targetCode = String(match.colorcode);
                            }
                        }

                        let new_material = this.createMaterial(targetCode) || this.createMaterial('15');
                        this.assignMat(child, new_material, index);
                    });
                }
            }

            if (child.material && child.isMesh && !child.material.map && !child.isLineSegments) {
                if (partMat && Array.isArray(partMat)) {
                    partMat.forEach(mat => {
                        if(mat.textureID) {
                            fetch(start_url + '/ajax/custompartsv2?fetch=true&id=' + mat.textureID, {
                                method: "GET",
                                credentials: "include",
                            })
                            .then(res => res.json())
                            .then(res => this.loadDecal(res, child))
                            .catch(err => {
                                tooltip("An unknown error occurred.");
                                console.error(err);
                                return false;
                            });
                        }
                    });
                }
            }

            child.userData.id = child.uuid;
            child.userData.ogmat = child.material;
        });

        let lines = [];
        let line_parts = [];

        group.traverse((o) => {
            if (o.userData && o.material) {
                if (o.userData.ldr_line && o.userData.parentLdraw) {
                    lines.push(o);
                }

                if (o.userData.ldraw) {
                    line_parts.push(o);
                }
            }
        });

        line_parts.forEach(part => {
            lines.forEach(l => {
                if (l.userData.parentLdraw === part.userData.ldraw) {
                    part.add(l);
                }
            });
        });

        blockGroup.attach(group);

        if (partMatrixWorld instanceof THREE.Matrix4) {
            blockGroup.matrixAutoUpdate = true;
            partMatrixWorld.decompose(blockGroup.position, blockGroup.quaternion, blockGroup.scale);
            blockGroup.updateMatrix();
            blockGroup.updateMatrixWorld(true);
        } else {
            if(!partIsLdr) {
                blockGroup.position.y = objectSize(blockGroup).y;
            }

            blockGroup.rotation.x = Math.PI;
        }

        blockGroup.userData.partName = group.userData.fileName;
        scene.add(blockGroup);

        blockGroups.push(blockGroup);
        selector.selectObject(blockGroup);

        let grid = new GridClass(THREE);
        grid.update(blockGroup);

        updatecolorelement();
        updateSceneData(GlobalEnv.scene, blockGroups);
        statehistory.saveState(generateSceneJSON());
    }

    assignMat(child, new_material, index) {
        Object.assign(child.material[index], new_material);
        child.material[index].userData.colorcode = new_material?.userData?.colorcode;

        child.traverse((o) => {
            if (o.isLineSegments && o.material && !Array.isArray(o.material) && o.material?.color) {
                o.material.color.set(new_material.userData.edgecolor); 
            } else if(o.isLineSegments && o.material && Array.isArray(o.material)) {
                o.material.forEach(mat => {
                    if(mat?.color) {
                        mat.color.set(new_material.userData.edgecolor);
                    }
                });
            }
        });
    }

    loadDecal(decal, obj, recolor = true) {
        const textureLoader = new THREE.TextureLoader();

        if(!decal?.part) {
            return;
        }

        if(!decal?.part?.texture) {
            return;
        }

        if(!decal?.part?.color) {
            return;
        }

        if(!decal?.part?.texture?.url) {
            return;
        }

        if(!decal?.part?.matrix?.local) {
            return;
        }

        if(!decal?.part?.matrix?.size) {
            return;
        }

        textureLoader.load(decal.part.texture.url, (texture) => {
            texture.colorSpace = THREE.SRGBColorSpace;

            const localMatrix = new THREE.Matrix4().fromArray(decal.part.matrix.local);
            const worldMatrix = new THREE.Matrix4().multiplyMatrices(obj.matrixWorld, localMatrix);
            const position = new THREE.Vector3();
            const quaternion = new THREE.Quaternion();
            const scale = new THREE.Vector3();

            worldMatrix.decompose(position, quaternion, scale);

            const rotation = new THREE.Euler().setFromQuaternion(quaternion);
            const size = new THREE.Vector3().fromArray(decal.part.matrix.size);
            const geometry = new THREE.DecalGeometry(obj, position, rotation, size);

            const material = new THREE.MeshBasicMaterial({
                map: texture,
                transparent: true,
                depthWrite: false,
                polygonOffset: true,
                polygonOffsetFactor: -4
            });

            const decal_mesh = new THREE.Mesh(geometry, material);

            if(recolor === true) {
                let obj_color = String(decal.part.color);
                if(obj?.material && Array.isArray(obj.material)) {
                    let main_mat_index = obj?.userData?.mainMat?.index || 1;
                    obj.material = this.createMaterial(obj_color);
                    obj.material[main_mat_index].userData.colorcode = obj_color;
                } else if(obj?.material && obj?.material?.userData && obj?.material?.userData?.colorcode) {
                    obj.material = this.createMaterial(obj_color);
                    obj.material.userData.colorcode = obj_color;
                }
            }

            obj.userData.isTexture = true;
            obj.userData.textureObj = decal;
            obj.userData.textureID = decal.id;
            obj.attach(decal_mesh);
        });
    }

    createMaterial(partColor) {
        const colorMap = new Map(ldrawColors.map(c => [String(c.code), c]));
        const colorMatch = colorMap.get(partColor);

        const materialName = colorMatch?.name || partColor;
        const materialType = colorMatch?.type || 'solid';
        const materialColor = colorMatch?.hex || '#ffffff';
        const materialEdge = colorMatch?.edge || '#000000';

        const params = {
            color: new THREE.Color(materialColor),
            opacity: colorMatch?.alpha / 255,
            transparent: true,
            reflectivity: 0.5,
            roughness: 0.15,
            metalness: 0.0,
            clearcoat: 0.4,
            envMapIntensity: 0.5,
            clearcoatRoughness: 0.1
        };

        switch (materialType) {
            case 'transparent':
                params.roughness = 0.02;
                params.transmission = 0.75;
                params.ior = 1.55;
                break;

            case 'chrome':
                params.roughness = 0.0;
                params.metalness = 1.0;
                params.clearcoat = 0.0;
                break;

            case 'metallic':
                params.roughness = 0.25;
                params.metalness = 0.75;
                params.clearcoatRoughness = 0.05;
                break;

            case 'matteMetallic':
                params.roughness = 0.45;
                params.metalness = 0.8;
                params.clearcoat = 0;
                break;

            case 'pearlescent':
                params.roughness = 0.3;
                params.clearcoat = 0.8;
                params.clearcoatRoughness = 0.1;
                break;

            case 'rubber':
                params.roughness = 0.9;
                params.metalness = 0;
                params.clearcoat = 0;
                break;

            case 'glitter':
                params.clearcoat = 1;
                params.roughness = 0.15;
                break;

            case 'speckle':
                params.roughness = 0.5;
                params.clearcoat = 0.2;
                break;

            case 'special':
            case 'solid':
            default:
                break;
        }

        let material = new THREE.MeshPhysicalMaterial(params);
        material.userData.colorcode = partColor;
        material.userData.edgecolor = materialEdge;
        material.name = materialName;
        return material;
    }

    createLegacyMaterial(colorhex) {
        const legacyColorPalette = {
            "C91A09": 4, // Bright Red
            "F8CC00": 14, // Bright Yellow
            "0020A0": 12, // Bright Blue
            "005700": 28, // Dark Green
            "FE8A18": 10, // Bright Orange
            "D941BB": 124, // Bright Violet / Dark Purple

            "000000": 0, // Black
            "FFFFFF": 15, // White
            "747371": 294, // Dark Stone Grey / Dark Bluish Grey
            "A3A2A4": 295, // Medium Stone Grey / Light Bluish Grey
            "958A73": 5, // Brick Yellow / Tan
            "6C5C4D": 8, // Dark Stone Grey / Dark Brown

            "812A00": 308, // Reddish Brown
            "5883C1": 23, // Medium Blue
            "4B974B": 37, // Sand Green
            "A52A2A": 59, // Dark Red
            "B36D2C": 38, // Dark Orange
            "FCB7BC": 223, // Bright Pink

            "60C0E0": 212, // Bright Light Blue
            "FBE696": 226, // Light Yellow
            "84B68D": 36, // Bright Green
            "92B28B": 335, // Bright Yellowish Green / Lime
            "002A5A": 26, // Dark Blue
            "DDDD22": 334, // Vibrant Yellow
        };

        let params = {
            reflectivity: 0.5,
            roughness: 0.15,
            metalness: 0.0,
            clearcoat: 0.4,
            envMapIntensity: 0.5,
            clearcoatRoughness: 0.1
        };

        let colorcode;
        if (colorhex in legacyColorPalette) {
            params.color = new THREE.Color(`#${colorhex}`);
            colorcode = legacyColorPalette[colorhex];
        } else {
            params.color = new THREE.Color("#FFFFFF");
            colorcode = 15;
        }

        let material = new THREE.MeshPhysicalMaterial(params);
        material.userData.colorcode = colorcode;
        return material;
    }
}

function createCustomMaterial(partColor, colormap) {
    const normalizedHex = String(partColor).toUpperCase().trim();

    const materialType = colormap.get(normalizedHex) || 'solid';

    const params = {
        color: new THREE.Color(normalizedHex),
        reflectivity: 0.5,
        roughness: 0.15,
        metalness: 0.0,
        clearcoat: 0.4,
        envMapIntensity: 0.5,
        clearcoatRoughness: 0.1
    };

    switch (materialType) {
        case 'transparent':
            params.transparent = true;
            params.opacity = 0.6;
            params.roughness = 0.02;
            params.transmission = 0.75;
            params.ior = 1.55;
            break;

        case 'chrome':
            params.roughness = 0.0;
            params.metalness = 1.0;
            params.clearcoat = 0.0;
            break;

        case 'metallic':
            params.roughness = 0.25;
            params.metalness = 0.75;
            params.clearcoatRoughness = 0.05;
            break;

        case 'matteMetallic':
            params.roughness = 0.45;
            params.metalness = 0.8;
            params.clearcoat = 0;
            break;

        case 'pearlescent':
            params.roughness = 0.3;
            params.clearcoat = 0.8;
            params.clearcoatRoughness = 0.1;
            break;

        case 'rubber':
            params.roughness = 0.9;
            params.metalness = 0;
            params.clearcoat = 0;
            break;

        case 'glitter':
            params.clearcoat = 1;
            params.roughness = 0.15;
            break;

        case 'speckle':
            params.roughness = 0.5;
            params.clearcoat = 0.2;
            break;

        case 'special':
        case 'solid':
        default:
            break;
    }

    return new THREE.MeshPhysicalMaterial(params);
}

function groupParts(objects) {
    const group = new THREE.Group();
    group.name = "ldgroup_" + makeid(8);
    group.userData.isGroup = true;

    GlobalEnv.scene.add(group);

    if (objects.children.length > 1) {
        objects.children.forEach(obj => {
            obj.updateMatrixWorld(true);
            group.attach(obj);
        });
    } else {
        object.updateMatrixWorld(true);
        group.attach(object);
    }

    updateSceneData(GlobalEnv.scene, blockGroups);
    return group;
}

function ungroupParts(group) {
    const parent = group.parent;

    while (group.children.length) {
        const child = group.children[0];
        child.updateMatrixWorld(true);
        parent.attach(child);
    }

    parent.remove(group);
}

function objectSize(obj) {
    if (!obj) {
        return new THREE.Vector3(0, 0, 0);
    }

    const b = new THREE.Box3().setFromObject(obj);
    const s = new THREE.Vector3();
    b.getSize(s);

    return s;
}

function serialize_part_name(rawName) {
    if (!rawName || typeof rawName !== 'string') {
        return "Unknown part";
    }

    return rawName.replace(/^(parts\/)?|(?:_?\.(dat|ldr))$/gi, "");
}

function partUVGen(geometry) {
    const positions = geometry.attributes.position;
    const uvArray = [];

    geometry.computeBoundingBox();
    const min = geometry.boundingBox.min;
    const max = geometry.boundingBox.max;

    const scaleX = 1 / (max.x - min.x);
    const scaleY = 1 / (max.y - min.y);

    for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i);
        const y = positions.getY(i);


        const u = (x - min.x) * scaleX;
        const v = (y - min.y) * scaleY;

        uvArray.push(u, v);
    }

    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvArray, 2));
}

function duplicatePart() {
    if (!multiSelectedObject || multiSelectedObject.size === 0) {
        return;
    }

    if (multiSelectedObject.size > 1) {
        tooltip('You can only duplicate one part at a time');
        return;
    }

    let ogmesh = Array.from(multiSelectedObject)[0];
    let clone = ogmesh.clone();

    if (clone.material) {
        clone.material = clone.material.clone();
    }

    return clone;
}

/*function generateSceneJSON(legacy = false) {
    const scenedata_name = document.querySelector("#save-popup input[name='name']").value.trim();
    const scenedata_desc = document.querySelector("#save-popup textarea[name='desc']").value.trim();

    let sceneData = {
        metadata: {
            generator: 'Gr8brik',
            file_version: '1.2.1.4',
            modeler_version: window.version,
            name: scenedata_name || "Unnamed project",
            description: scenedata_desc || null
        },
        camera: {
            'x': Math.round(GlobalEnv.camera.position.x),
            'y': Math.round(GlobalEnv.camera.position.y),
            'z': Math.round(GlobalEnv.camera.position.z)
        },
        blocks: [],
        materials: [],
    };

    GlobalEnv.scene.traverse(function (child) {
        if (child.isMesh && !child.isLineSegments && child.userData && !child.userData.ldr_line && child.userData.isBlock && child.userData.ldraw) {
            const mesh_child = child;
            const pos = new THREE.Vector3();
            const rot = new THREE.Quaternion();
            const scale = new THREE.Vector3();
            const euler = new THREE.Euler();

            mesh_child.updateMatrixWorld(true);
            mesh_child.getWorldPosition(pos);
            mesh_child.getWorldQuaternion(rot);
            mesh_child.getWorldScale(scale);
            euler.setFromQuaternion(rot);

            const materials = [];
            let mesh_color;
            let mesh_opacity;
            let mat_opacity;
            let mesh_texturedata;

            if (Array.isArray(mesh_child.material)) {
                let LAYER_INDEX = 0;

                mesh_color = mesh_child.material[1].color.getHexString().toLowerCase();

                if (mesh_child.material[1].transparent) {
                    let opa_num = mesh_child?.material[1]?.opacity || 1.0;
                    mesh_opacity = +opa_num.toFixed(2);
                }

                if (mesh_child.material[1].map) {
                    mesh_texture = mesh_child.material[1].map;
                    mesh_texturedata = mesh_child.userData.textureData;
                }

                mesh_child.material.forEach(mat => {
                    let opa_num = mat.opacity || 1.0;
                    mat_opacity = +opa_num.toFixed(2);

                    const materialData = {
                        id: LAYER_INDEX,
                        array: true,
                        name: mat.name,
                        obj: mesh_child.userData.id || mesh_child.uuid,
                        colorcode: mat.userData.colorcode || 0,
                        textureID: mesh_child.userData.textureID || null,
                        textureObj: mesh_child.userData.textureObj?.part || null,
                        opacity: mat_opacity,
                    }

                    materials.push(materialData);
                    sceneData.materials.push(materialData);
                    LAYER_INDEX += 1;
                });
            } else {
                mesh_color = mesh_child.material.color.getHexString().toLowerCase();

                if (mesh_child.material.transparent) {
                    let opa_num = mesh_child?.material?.opacity || 1.0;
                    mesh_opacity = +opa_num.toFixed(2);
                }

                if (mesh_child.material.map) {
                    mesh_texture = mesh_child.material.map;
                    mesh_texturedata = mesh_child.userData.textureData;
                }

                const materialData = {
                    id: mesh_child.userData.id || mesh_child.uuid,
                    array: false,
                    name: mesh_child.material.name,
                    obj: mesh_child.userData.id || mesh_child.uuid,
                    colorcode: mesh_child.material.userData.colorcode || 0,
                    textureID: mesh_child.userData.textureID || null,
                    textureObj: mesh_child.userData.textureObj?.part || null,
                    opacity: mesh_opacity,
                }

                materials.push(materialData);
                sceneData.materials.push(materialData);
            }

            const blockData = {
                color: mesh_color,
                matrixw: {
                    elements: clean_matrix(mesh_child.matrixWorld.elements)
                },
                id: mesh_child.userData.id || mesh_child.uuid,
                ldraw: mesh_child.userData.ldraw.replace("parts/", ""),
                materials,
            };

            if (legacy) {
                blockData.position = {
                    x: Math.round(pos.x),
                    y: Math.round(pos.y),
                    z: Math.round(pos.z)
                }

                blockData.rotation = {
                    x: Math.round(euler.x),
                    y: Math.round(euler.y),
                    z: Math.round(euler.z)
                }

                blockData.texturedata = mesh_texturedata || null;
                blockData.opacity = mesh_opacity || "1.0";
            }

            sceneData.blocks.push(blockData);
        }
    });

    return JSON.stringify(sceneData);
}*/

/**
 * Seralized scene into Gr8brik format json
 * @param {boolean} legacy 
 * @returns JSON
 */
function generateSceneJSON(legacy = false) {
    const env = new Experience();
    const name = document.querySelector("#save-popup input[name='name']").value.trim();
    const desc = document.querySelector("#save-popup textarea[name='desc']").value.trim();

    let sceneData = {
        metadata: {
            generator: 'Gr8brik',
            file_version: '1.2.1.5',
            modeler_version: window.version,
            name: name || "Unnamed project",
            description: desc || null
        },
        camera: {
            'x': Math.round(env.camera.position.x),
            'y': Math.round(env.camera.position.y),
            'z': Math.round(env.camera.position.z)
        },
        blocks: [],
        materials: [],
    };

    let matMap = new Map();
    function getMatIndex(mat, child) {
        let opacity = +(mat.opacity ? mat.opacity : 1.0).toFixed(2);
        let colorcode = mat.userData?.colorcode || 0;
        let textureID = child.userData?.textureID || null;
        let textureObj = child.userData?.textureObj?.part || null;
        let name = mat.name || "";
        let signature = `${name}|${colorcode}|${opacity}|${textureID}|${textureObj}`;

        if (!matMap.has(signature)) {
            let index = sceneData.materials.length;
            matMap.set(signature, index);

            sceneData.materials.push({
                id: index,
                name,
                colorcode,
                textureID,
                textureObj,
                opacity,
            });
        }

        return matMap.get(signature);
    }

    GlobalEnv.scene.traverse(function (child) {
        if (child.isMesh && !child.isLineSegments && child.userData && !child.userData.ldr_line && child.userData.isBlock && child.userData.ldraw) {
            const mesh_child = child;
            const pos = new THREE.Vector3();
            const rot = new THREE.Quaternion();
            const scale = new THREE.Vector3();
            const euler = new THREE.Euler();

            mesh_child.updateMatrixWorld(true);
            mesh_child.getWorldPosition(pos);
            mesh_child.getWorldQuaternion(rot);
            mesh_child.getWorldScale(scale);
            euler.setFromQuaternion(rot);

            let mesh_color;
            let mesh_opacity;
            let mesh_texturedata;
            let mesh_materials; // index (number) or array of indices (number[])

            if (Array.isArray(mesh_child.material)) {
                let primary = mesh_child.material[1] || mesh_child.material[0];
                mesh_color = primary.color.getHexString().toLowerCase();

                if (primary.transparent) {
                    let opa_num = primary.opacity ?? 1.0;
                    mesh_opacity = +opa_num.toFixed(2);
                }

                if (primary.map) {
                    mesh_texturedata = mesh_child.userData.textureData;
                }

                mesh_materials = mesh_child.material.map(mat => getMatIndex(mat, mesh_child));
            } else {
                mesh_color = mesh_child.material.color.getHexString().toLowerCase();

                if (mesh_child.material.transparent) {
                    let opa_num = mesh_child.material.opacity ?? 1.0;
                    mesh_opacity = +opa_num.toFixed(2);
                }

                if (mesh_child.material.map) {
                    mesh_texturedata = mesh_child.userData.textureData;
                }

                mesh_materials = [getMatIndex(mesh_child.material, mesh_child)];
            }

            let data = {
                id: mesh_child.userData.id || mesh_child.uuid,
                ldraw: mesh_child.userData.ldraw.replace("parts/", ""),
                matrixw: clean_matrix(mesh_child.matrixWorld.elements),
                materials: mesh_materials,
            };

            if (legacy) {
                data.position = {
                    x: Math.round(pos.x),
                    y: Math.round(pos.y),
                    z: Math.round(pos.z)
                };

                data.rotation = {
                    x: Math.round(euler.x),
                    y: Math.round(euler.y),
                    z: Math.round(euler.z)
                };

                data.color = mesh_color;
                data.texturedata = mesh_texturedata || null;
                data.opacity = mesh_opacity || "1.0";
            }

            sceneData.blocks.push(data);
        }
    });

    return JSON.stringify(sceneData);
}
window.generateSceneJSON = generateSceneJSON;

// clears all scene content and restores defaults
window.wipe_scene = GlobalEnv.wipe_scene;

//cleans matrixes to save file output size
function clean_matrix(elm, precision = 4) {
  return elm.map(val => {
    let round = parseFloat(val.toFixed(precision));
    return round === -0 ? 0 : round;
  });
}

//complex selection logic
multiSelectedObject = new Set();
selectionGroup = new THREE.Group();
GlobalEnv.scene.add(selectionGroup);

window.multiSelectedObject = multiSelectedObject;
window.selectionGroup = selectionGroup;

window.addEventListener('pointerdown', function (event) {
    let target = event.target;
    let container = document.querySelector(".scene");
    const rect = container.getBoundingClientRect();

    if(AppStatus.get() === AppStatus.TEXTUREEDIT) {
        selector.clearSelection();
        return;
    }

    if (!container.contains(target)) {
        return;
    }

    if (GlobalEnv.transformControls.dragging || GlobalEnv.transformControls.pointerIsOver) {
        return;
    }

    GlobalEnv.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    GlobalEnv.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    GlobalEnv.raycaster.setFromCamera(GlobalEnv.mouse, GlobalEnv.camera);

    const targets = [];
    GlobalEnv.scene.traverse((obj) => {
        if (obj.visible && obj.userData?.isBlock) {
            targets.push(obj);
        }
    });

    let intersects = GlobalEnv.raycaster.intersectObjects(targets, true);

    if (intersects.length > 0) {
        let hit = intersects[0].object;
        selector.getIntersects(hit);
    } else {
        selector.clearSelection();
    }
});

class SelectorClass {
    getIntersects(hit) {
        let block = null;
        let group = null;

        let current = hit;

        while (current) {
            if (current.userData?.isGroup) {
                group = current;
                break;
            }

            if (current.userData?.isBlock && current.userData?.ldraw) {
                block = current;
            }

            current = current.parent;
        }

        hit = group || block;

        if (hit) {
            if (event.shiftKey) {
                this.selectObject(hit, "add");
            } else if (event.ctrlKey) {
                this.selectObject(hit, "toggle");
            } else {
                this.selectObject(hit, "replace");
            }
        }
    }

    selectObject(obj, mode = "replace") {
        while (obj?.parent && !obj?.userData?.isBlock && !obj?.userData?.ldraw && !obj?.userData?.isGroup) {
            obj = obj.parent;
        }

        if (!obj?.userData?.isBlock && !obj?.userData?.ldraw && !obj?.userData?.isGroup) {
            return;
        }

        if (mode === "replace") {
            this.clearSelection();
        }

        if (mode === "toggle" && multiSelectedObject.has(obj)) {
            this.deselect(obj);
            return;
        }

        multiSelectedObject.add(obj);
        this.updateSelection();
    }

    getParent(child) {
        let uuid = child.userData.ogpraent;

        if (uuid) {
            let parent = GlobalEnv.scene.getObjectByProperty('uuid', uuid);

            if (parent) {
                return parent;
            }
        }

        return GlobalEnv.scene;
    }

    updateSelection() {
        if (multiSelectedObject.size === 0) {
            GlobalEnv.transformControls.detach();
            return;
        }

        let children = [...selectionGroup.children];
        children.forEach(child => {
            let ogparent = this.getParent(child);
            ogparent.attach(child);
        });

        let box = new THREE.Box3();
        multiSelectedObject.forEach(o => {
            highlight(o);
            box.expandByObject(o);
        });

        let center = new THREE.Vector3();
        box.getCenter(center);

        selectionGroup.position.copy(center);
        selectionGroup.rotation.set(0, 0, 0);
        selectionGroup.scale.set(1, 1, 1);
        selectionGroup.updateMatrixWorld(true);

        multiSelectedObject.forEach(o => {
            if (!o.userData.ogparent && o.parent) {
                o.userData.ogparent = o.parent.uuid;
            }

            selectionGroup.attach(o);

            o.traverse(child => {
                if (child.isMesh && child.material) {
                    if (Array.isArray(child.material)) {
                        child.material.forEach(mat => mat.needsUpdate = true);
                    } else {
                        if (child.material.userData && child.material.userData.colorcode) {
                            setColor(child.material.userData.colorcode);
                        }

                        child.material.needsUpdate = true;
                    }
                }
            });
        });

        GlobalEnv.transformControls.attach(selectionGroup);

        updateSceneData(GlobalEnv.scene, blockGroups);
        updatecolorelement();
        update_selected_map(selectionGroup);
    }

    deselect(obj) {
        if (!multiSelectedObject.has(obj)) {
            return;
        }

        unhighlight(obj);
        multiSelectedObject.delete(obj);

        const ogparent = this.getParent(obj);
        ogparent.attach(obj);

        obj.traverse(child => {
            if (child.isMesh && child.material) {
                if (Array.isArray(child.material)) {
                    child.material.forEach(mat => mat.needsUpdate = true);
                } else {
                    child.material.needsUpdate = true;
                }
            }
        });

        delete obj.userData.ogparent;

        if (multiSelectedObject.size > 0) {
            this.updateSelection();
        } else {
            GlobalEnv.transformControls.detach();
        }

        updateSceneData(GlobalEnv.scene, blockGroups);
    }

    clearSelection() {
        const items = [...multiSelectedObject];

        for (let i = items.length - 1; i >= 0; i--) {
            this.deselect(items[i]);
        }
    }
}
window.selector = new SelectorClass();

function highlight(obj) {
    obj.traverse(child => {
        const mat = child.material;
        if (mat && mat.emissive) {
            mat.userData = mat.userData || {};
            mat.userData.isHighlighted = true;
            mat.emissive.set(0x333333);
            mat.emissiveIntensity = 2;
        }
    });
}

function unhighlight(obj) {
    obj.traverse(child => {
        const mat = child.material;
        if (mat && mat.emissive) {
            mat.userData = mat.userData || {};
            mat.userData.isHighlighted = false;
            mat.emissive.set(0x000000);
            mat.emissiveIntensity = null;
        }
    });
}

document.getElementById("undo-action").addEventListener("click", function () {
    statehistory.undo();
});

document.getElementById("redo-action").addEventListener("click", function () {
    statehistory.redo();
});