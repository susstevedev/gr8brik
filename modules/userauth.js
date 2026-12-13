import { tooltip, tooltipAlert } from './tooltip.js';

class UserAuth {
    constructor(start_url) {
        this.URL = start_url;
        this.field = document.getElementById("username-field");
        this.currentUserObj = null;
        this.loggedin = false;
    }

    async login() {
        fetch(this.URL + "/ajax/user.php?ajax=true", {
            credentials: 'include',
        })
        .then(res => res.json())
        .then(response => {
            if (response.success && response.user) {
                this.field.innerHTML = null;

                const name = document.createElement('span');
                name.innerText = response.user.name;
                name.style.paddingRight = "10px";

                this.field.appendChild(name);
                this.field.setAttribute("href", this.URL + "/acc/creations");

                if (response.user.alert != null && response.user.alert != undefined && response.user.alert != 0) {
                    const notification = document.createElement('span');
                    notification.innerText = response.alert;
                    notification.classList.add('user-notif-count');

                    this.field.appendChild(notification);
                }

                this.currentUser(response);
                this.loggedin = true;
                tooltip('Logged in as ' + response.user.name);
            } else {
                console.error("An error occured while authenticating: " + response.error);
                document.getElementById("username-field").innerHTML = "Login";
                this.loggedin = false;
            }
            this.ui_login(response);
        })
        .catch(async (err) => {
            this.loggedin = false;
            try {
                let res = await err.response.json();
                console.error(res.error);
                this.ui_login(res);
            } catch {
                console.error("An error occured while authenticating: " + err);
                this.ui_login(null);
            }
        });
    }

    getWarnStatus() {
        fetch(this.URL + "/ajax/user.php?get_warn_status=true", {
            credentials: 'include',
        })
        .then(res => res.json())
        .then(response => {
            if (response.status == "yes" && response.success == true) {
                tooltipAlert(response.text, response.reason, response.additional, response.button);

                // rerun login function to update user information (logging user out if they get banned instead of just warned)
                this.login();
            } else if (response.success == false) {
                console.error("An error occured while authenticating: " + response.error);
            }
        })
        .catch(async (err) => {
            try {
                const res = await err.response.json();
                console.error("An error occured while authenticating: " + res.error);
            } catch {
                console.error("An error occured while authenticating: " + err);
            }
        });
    }

    currentUser(response) {
        this.loggedin = true;

        this.currentUserObj = {
            'userid': response.user.id,
            'username': response.user.name,
            'picture': response.user.picture,
            'verified': response.user.is_verified,
        }
    }

    is_logged_in() {
        return this.loggedin;
    }

    get_current_user() {
        return this.currentUserObj;
    }

    ui_login(response) {
        let sels = {
            'container': document.querySelector('#settings-account-auth'),
            'logout': document.querySelector('#settings-account-loggedout'),
            'username': document.querySelector('#settings-account-auth .username'),
            'pfp': document.querySelector('#settings-account-auth .pfp'),
            'pfpImg': document.querySelector('#settings-account-auth .pfp img'),
            'stats': document.querySelector('#settings-account-auth .stats'),
            'statsFollowing': document.querySelector('#settings-account-auth .stats .following .stat'),
            'statsFollowers': document.querySelector('#settings-account-auth .stats .followers .stat'),
            'statsCreations': document.querySelector('#settings-account-auth .stats .creations .stat'),
            'notVerified': document.querySelector('#settings-account-auth .notverified'),
        };

        sels.container.style.display = 'block';

        if (response && !response.error && response.success && response.user) {
            sels.logout.style.display = 'none';

            if (response.user.name) {
                sels.username.textContent = response.user.name;
                sels.username.style.display = 'block';
            }

            if (response.user.picture_small) {
                sels.pfpImg.src = response.user.picture_small;
                sels.pfp.style.display = 'block';
            }

            if(response.user.stats) {
                sels.stats.style.display = 'block';
                sels.statsFollowing.innerText = response.user.stats?.following || 0;
                sels.statsFollowers.innerText = response.user.stats?.followers || 0;
                sels.statsCreations.innerText = response.user.stats?.creations || 0;
            }

            if(response.user.is_verified !== true) {
                sels.notVerified.style.display = 'block';
            }
        } else {
            sels.pfp.style.display = 'none';
            sels.username.style.display = 'none';
            sels.stats.style.display = 'none';
            sels.notVerified.style.display = 'none';

            sels.logout.style.display = 'block';
            sels.logout.querySelector('.message').textContent = 'Logged out';
            sels.logout.querySelector('.text').innerHTML = `Log in to an account to save creations to node <a href="${this.URL}"><b>${this.URL}</b></a>`;
        }
    }
}

class fromCloud {
    constructor(start_url, UserAuth) {
        this.URL = start_url;
        this._UserAuth = UserAuth;
        this.SERVER_CODES = {
            'NO_LOGIN': 'Please login to view your creations',
            'QUERY_NO_CREATIONS': 'No creations found',
            'ACC_NO_CREATIONS': 'You don\'t have any creations yet',
            'CREATION_404': 'Creation not found',
            'EDIT_GENERIC': 'Failed to update creation',
        };
    }

    get_user_creations(open_model = true, page = 1) {
        if(!this._UserAuth.is_logged_in()) {
            tooltip(this.SERVER_CODES['NO_LOGIN']);
            return;
        }

        const you = this._UserAuth.get_current_user().username ?? 'you';
        const popup = document.getElementById('user-creations-popup');
        const container = document.getElementById('user-creations-wrapper');
        const nextbutton = document.getElementById('user-creations-foward-button');
        const template = document.getElementById('gr8-creation-template');

        fetch(this.URL + `/acc/creations?my_creations=true&page=${page}`, {
            credentials: 'include',
        })
        .then(res => res.text())
        .then(data => {
            try {
                data = JSON.parse(data);
            } catch (error) {
                tooltip('Could not parse as JSON');
                console.error(error);
                return;
            }

            if (data === null) {
                tooltip('Empty response');
                return;
            }

            if(data.success && data.creations) {
                let thumb_url = this.URL;
                data.creations.forEach(r => {
                    const clone = template.content.cloneNode(true);

                    clone.querySelector('.creation-card').setAttribute('data-id', r.model_id);
                    clone.querySelector('.creation-card').setAttribute('data-doopen', open_model);
                    clone.querySelector('.creation-title').innerHTML = r.title;
                    clone.querySelector('.meta-author .user').innerHTML = you ?? 'you';
                    clone.querySelector('.meta-author .date').innerHTML = r.date;
                    clone.querySelector('.creation-thumbnail').setAttribute('src', thumb_url + r.thumb);

                    clone.querySelector('.views').append(r.views + ' views');
                    clone.querySelector('.favs').append(r.likes + ' favorites');
                    clone.querySelector('.size').append(r.size);
                    clone.querySelector('.comments').append(r.comments + ' comments');

                    container.appendChild(clone);
                });

                let nextpage = page + 1;

                popup.style.display = 'block';
                nextbutton.setAttribute('data-doopen', open_model);
                nextbutton.setAttribute('data-nextpage', nextpage);
            } else if (data.code) {
                tooltip(this.SERVER_CODES[response.code] || 'An error has occured');
                return;
            } else {
                nextbutton.remove();
            }
        });
    };
}

export { UserAuth, fromCloud };