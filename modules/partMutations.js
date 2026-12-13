import { Experience, THREE, SetManager } from "./appInit.js";
import { AppStatus } from "./appStatus.js";
import { GridClass } from './grid.js';
import { tooltip } from './tooltip.js';
import { updateSceneData } from "./updatescenedata.js";

function deletePart(targetUUID) {
    if(!confirm('Are you sure you want to remove this part from the scene?')) {
        return;
    }

    if (!targetUUID) {
        return;
    }

    let exp = new Experience();

    if (multiSelectedObject.size > 1) {
        selector.clearSelection();
        return;
    }

    let part = null;

    for (let obj of multiSelectedObject) {
        if (obj.uuid === targetUUID) {
            part = obj;
            break;
        }
    }

    if (!part) {
        part = selectionGroup.children.find(child => child.uuid === targetUUID);
    }

    if (!part) {
        part = exp.scene.getObjectByProperty('uuid', targetUUID);
    }

    if (!part) {
        tooltip('No part found with this UUID');
        return;
    }

    if (part.isMesh || part.isGroup) {
        if (exp.transformControls) {
            exp.transformControls.detach();
        }

        if (multiSelectedObject.has(part)) {
            selector.deselect(part);
        }

        selectionGroup.remove(part);

        let grid_class_e = new GridClass(THREE);
        grid_class_e.update(part);

        if (part.parent) {
            part.parent.remove(part);
        }

        delete part.userData.ogparent;

        if (part.geometry) {
            part.geometry.dispose();
        }

        if (part.material) {
            if (Array.isArray(part.material)) {
                part.material.forEach(mat => mat.dispose());
            } else {
                part.material.dispose();
            }
        }

        if (multiSelectedObject.size === 0) {
            let children = [...selectionGroup.children];
            children.forEach(child => {
                selectionGroup.remove(child);
                delete child.userData.ogparent;
            });
        }

        part.updateMatrixWorld(true);
        tooltip('Deleted part');
    } else {
        tooltip('Part is not a valid mesh');
    }

    exp.scene.updateMatrixWorld(true);
    updateSceneData(exp.scene, window.blockGroups);
    statehistory.saveState(window.generateSceneJSON());
}

function getPartByUUID() {
    let obj;

    if (multiSelectedObject.size === 1) {
        obj = [...multiSelectedObject][0].uuid;
    } else if (selectionGroup.children.length === 1) {
        obj = selectionGroup.children[0].uuid;
    } else {
        return;
    }

    return obj;
}

function movePart(mode) {
    if(AppStatus.get() === AppStatus.TEXTUREEDIT) {
        return;
    }

    switch (mode) {
        case 'drag':
            GlobalEnv.transformControls.setMode('translate');
            tooltip('Changed to drag parts');
            break;

        case 'rotate':
            GlobalEnv.transformControls.setMode('rotate');
            tooltip('Changed to rotate parts');
            break;

        case 'scale':
            GlobalEnv.transformControls.setMode('scale');
            tooltip('Changed to the secret scale parts');
            break;
    
        default:
            break;
    }
}

export { deletePart, getPartByUUID, movePart };