class AppStatus {
    static EDIT = new AppStatus('edit');
    static VIEW = new AppStatus('view');
    static TEXTUREEDIT = new AppStatus('textureedit');

    constructor(name) {
        this.name = name;
        return Object.freeze(this);
    }

    static set(name) {
        this.STATUS = new AppStatus(name);
    }

    static get() {
        return this.STATUS.name;
    }
}

export { AppStatus };