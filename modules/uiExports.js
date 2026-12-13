import { Experience, THREE } from "./appInit.js";
import { saveSettings } from "../settings.js";
import { isDark } from './objectutils.js';
import { GridClass } from './grid.js';

function applyTransparent(ui_trans) {
    let exp = new Experience();
    if (ui_trans) {
        let elements = document.querySelectorAll('.ui-canbe-trans');
        elements.forEach(element => {
            element.classList.add('trans');
        });
    } else {
        let elements = document.querySelectorAll('.ui-canbe-trans');
        elements.forEach(element => {
            element.classList.remove('trans');
        });
    }
    exp.scene.updateMatrixWorld(true);
    saveSettings();
}

function applyHdri(use_hdri, background) {
    let exp = new Experience();
    let scene = exp.scene;
    let renderer = exp.renderer;

    if (use_hdri) {
        let rgbe_loader = new THREE.HDRLoader();
        let hdris = scene.userData.hdris;
        let selected = hdris.selected;
        let hdr_url;

        let selectedHdr = hdris[selected];
        hdr_url = selectedHdr ? selectedHdr.url : hdris[0].url;

        rgbe_loader.load(hdr_url, function (texture) {
            texture.mapping = THREE.EquirectangularReflectionMapping;
            scene.environment = texture;

            if (background && !scene.userData.flatcamera) {
                scene.background = texture;
                document.body.classList.add('hdri-active');

                if (isDark()) {
                    document.body.classList.add("dark");
                    document.getElementById("darkmode-enable").setAttribute('checked', 'true');
                } else {
                    if (document.body.classList.contains("dark")) {
                        document.body.classList.remove("dark");
                        document.getElementById("darkmode-enable").setAttribute('checked', 'false');
                    }
                }
            } else {
                renderer.setClearAlpha(0);
                document.body.classList.remove('hdri-active');
                scene.background = null;
            }
        });

        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.0;
    } else {
        renderer.setClearAlpha(0);
        document.body.classList.remove('hdri-active');
        scene.background = null;
        scene.environment = null;
    }

    if (isDark()) {
        document.body.classList.add("dark");
        document.getElementById("darkmode-enable").setAttribute('checked', 'true');
    } else {
        if (document.body.classList.contains("dark")) {
            document.body.classList.remove("dark");
            document.getElementById("darkmode-enable").setAttribute('checked', 'false');
        }
    }

    scene.updateMatrixWorld(true);
    saveSettings();
}

function applyDark() {
    if (isDark()) {
        document.body.classList.add("dark");
        document.getElementById("darkmode-enable").setAttribute('checked', 'true');
    } else {
        if (document.body.classList.contains("dark")) {
            document.body.classList.remove("dark");
            document.getElementById("darkmode-enable").setAttribute('checked', 'false');
        }
    }

    let grid_class = new GridClass(THREE);
    grid_class.remove();
    grid_class.create();
}

export { applyTransparent, applyHdri, applyDark };