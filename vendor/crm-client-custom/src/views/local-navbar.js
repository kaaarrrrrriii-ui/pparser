define('custom:views/local-navbar', ['views/site/navbar', 'ajax'], function (Navbar, Ajax) {
    return class extends Navbar {
        setupMenu() {
            this.menuDataList = [];
        }

        getTabList() {
            return super.getTabList().filter(tab => tab !== 'Home');
        }

        getLogoSrc() {
            return this.getBasePath() + 'client/custom/img/zenko-mark.png';
        }

        afterRender() {
            const brand = this.element.querySelector('.navbar-brand');
            brand.classList.add('zenko-brand');
            const mark = brand.querySelector('img');
            mark.className = 'zenko-mark';
            mark.alt = '';
            brand.append(this.getConfig().get('applicationName'));

            const menu = this.element.querySelector('.menu-container');
            const dark = this.getThemeManager().getParam('isDark') === true;
            const item = document.createElement('li');
            item.className = 'zenko-theme-control';
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn btn-text zenko-theme-toggle';
            button.setAttribute('aria-label', 'Тёмная тема');
            button.setAttribute('aria-pressed', String(dark));
            button.title = dark ? 'Включить светлую тему' : 'Включить тёмную тему';

            const icon = document.createElement('span');
            icon.className = dark ? 'fas fa-sun' : 'fas fa-moon';
            icon.setAttribute('aria-hidden', 'true');
            button.append(icon);
            button.addEventListener('click', () => this.changeTheme(button, dark ? 'Espo' : 'Dark'));
            item.append(button);
            menu.replaceWith(item);
            super.afterRender();
        }

        async changeTheme(button, theme) {
            button.disabled = true;
            try {
                await Ajax.putRequest('Preferences/' + this.getPreferences().id, {theme});
                window.location.reload();
            } catch {
                // EspoCRM displays request errors.
            } finally {
                button.disabled = false;
            }
        }
    };
});
