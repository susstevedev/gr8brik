import { THREE } from "./appInit.js";
import { autosave } from "./autosave.js";

function updateSceneData(scene, groups) {
    if (groups && groups.length > 0) {
        groups.forEach(function (g) {
            g.updateMatrixWorld(true);
            let tinymesh = false;

            g.traverse(function (child) {
                child.updateMatrixWorld(true);

                let bbox = new THREE.Box3().setFromObject(child);
                let size = new THREE.Vector3();
                bbox.getSize(size);

                if (child.isMesh) {
                    if (size.x < child.scale || size.y < child.scale || size.z < child.scale) {
                        tinymesh = true;
                    }
                }
            });

            g.userData.noSnap = tinymesh;
        });
        scene.updateMatrixWorld(true);
    }

    if (multiSelectedObject) {
        if (scene.children.length != 0) {
            autosave();
        }
    }

    window.scenegraph.updatescene(scene);
    window.scenegraph.updategraph();
}

export { updateSceneData };