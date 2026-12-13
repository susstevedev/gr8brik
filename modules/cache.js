import { THREE } from "./appInit.js";

class Cache {
    constructor(path) {
        this.CACHED = [];
        this.ldrawPath = path;
    }

    sync() {
        let CACHES = localStorage.getItem(`CACHED`) ?? undefined;

        if(CACHES !== undefined) {
            let parts = JSON.parse(CACHES);
            let map = new Map();

            [...parts, ...this.CACHED].forEach(function (part) {
                map.set(part.id, part);
            });

            localStorage.setItem("CACHED", JSON.stringify(Array.from(map.values())));
        } else {
            localStorage.setItem("CACHED", JSON.stringify(this.CACHED));
        }

        this.CACHED = []; //reset
    }

    async get(partId) {
        let CACHES = localStorage.getItem(`CACHED`) ?? undefined;

        if(CACHES !== undefined) {
            let parts = JSON.parse(CACHES) ?? null;

            if(parts !== null) {
                let part = parts.find((p) => p.id == partId) ?? null;

                if (part !== null && part?.ldraw !== null) {
                    return part.ldraw;
                }
            }
        }

        let fileLoader = new THREE.FileLoader();
        try {
            let text = await fileLoader.loadAsync(`${this.ldrawPath}actual/parts/${partId}.dat`);
            this.cachepart(partId, text);
            return text;
        } catch (error) {
            console.error("Failed to load part file:", error);
            return null;
        }
    }

    cachepart(partId, text) {
        try {
            let part = {
                id: partId,
                ldraw: text,
            };

            this.CACHED.push(part);
            this.sync();
            return;
        } catch (error) {
            console.error(error);
            return;
        }
    }
}

export { Cache };