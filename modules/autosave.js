function autosave() {
    let jsonData = generateSceneJSON();
    localStorage.setItem("localsave", jsonData);
}

function read_autosave() {
    let saved = localStorage.getItem("localsave");

    if (confirm("Are you sure you want to proceed? Doing so will clear your current scene.")) {
        if (saved) {
            try {
                window.wipe_scene();

                const parsed = JSON.parse(saved);
                window.loadSceneFromJSON(parsed);

                if(parsed.camera) {
                    let nx = parsed.camera.x;
                    let ny = parsed.camera.y;
                    let nz = parsed.camera.z;
                    GlobalEnv.camera.position.set(nx, ny, nz);
                }
            } catch (e) {
                console.warn("failed to load autosave " + e);
            }
        }
    } else {
        return;
    }
}

function clear_autosave() {
    const saved = localStorage.getItem("localsave");

    if (saved) {
        try {
            let parsed = JSON.parse(saved);
            parsed.blocks = null;
            parsed.camera = null;
            localStorage.removeItem("localsave");

            tooltip('Cleared autosave');
        } catch (e) {
            console.warn("failed to load autosave " + e);
        }
    }
}

export { autosave, read_autosave, clear_autosave };