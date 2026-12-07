define('custom:views/lead-list', ['views/list'], function (ListView) {
    return class extends ListView {
        setup() {
            super.setup();
            this.statuses = ['', ...this.getMetadata().get('entityDefs.Lead.fields.status.options')];
            const savedStatus = this.getStorage().get('state', 'leadStatus');
            this.setStatus(this.statuses.includes(savedStatus) ? savedStatus : '');
            this.listenTo(this.collection, 'sync', () => this.updateStatusCounts());
            this.listenTo(this.collection, 'change:status', (model, status, options) => {
                if (options?.sync && this.element?.isConnected) this.reloadStatusList();
            });
        }

        isActualForReuse() {
            // Editing a lead can change which tab contains it while the list is closed.
            return false;
        }

        setupSearchManager() {
            super.setupSearchManager();
            if (['actual', 'converted'].includes(this.searchManager.get().primary)) {
                this.searchManager.setPrimary(null);
                this.searchManager.clearPreset();
                this.collection.where = this.searchManager.getWhere();
            }
        }

        afterRender() {
            super.afterRender();
            const host = this.element.querySelector(':scope > .search-container');
            if (!host) return;

            const bar = document.createElement('div');
            bar.className = 'lead-status-tabs';
            bar.style.cssText = 'display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 8px';
            bar.setAttribute('role', 'group');
            bar.setAttribute('aria-label', 'Статус лида');
            this.statusButtons = new Map(this.statuses.map(status => {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'btn btn-default';
                button.textContent = status ? this.getLanguage().translateOption(status, 'status', 'Lead') : 'Все';
                button.dataset.label = button.textContent;
                button.onclick = () => {
                    this.setStatus(status);
                    this.getStorage().set('state', 'leadStatus', status);
                    this.updateStatusButtons();
                    this.reloadStatusList();
                };
                bar.append(button);
                return [status, button];
            }));
            host.before(bar);
            this.updateStatusButtons();
            if (this.collection.isFetched) this.updateStatusCounts();
        }

        setStatus(status) {
            this.status = status;
            this.statusCondition = status ? {type: 'equals', attribute: 'status', value: status} : null;
            this.collection.whereAdditional = this.statusCondition ? [this.statusCondition] : [];
        }

        reloadStatusList() {
            this.collection.abortLastFetch();
            this.collection.offset = 0;
            const recordView = this.getRecordView();
            if (recordView?.isRendered()) {
                const list = this.element.querySelector('.list-container');
                if (!list.hasAttribute('aria-busy')) {
                    list.setAttribute('aria-busy', 'true');
                    list.style.visibility = 'hidden';
                    this.listenToOnce(recordView, 'after:render', () => {
                        list.removeAttribute('aria-busy');
                        list.style.visibility = '';
                    });
                }
                recordView.uncheckAll();
            }
            this.collection.reset();
            this.collection.fetch().catch(() => {});
        }

        updateStatusButtons() {
            for (const [status, button] of this.statusButtons) {
                button.classList.toggle('active', status === this.status);
                button.setAttribute('aria-pressed', String(status === this.status));
            }
        }

        updateStatusCounts() {
            if (!this.statusButtons) return;
            const where = this.collection.getWhere().filter(condition => condition !== this.statusCondition);
            const buttons = this.statusButtons;
            this.statusCounts?.forEach(collection => collection.abortLastFetch());
            const requests = [];
            this.statusCounts = requests;

            for (const [status, button] of buttons) {
                button.textContent = button.dataset.label;
                this.getCollectionFactory().create('Lead').then(async collection => {
                    if (this.statusCounts !== requests || !button.isConnected) return;
                    requests.push(collection);
                    collection.maxSize = 1;
                    collection.where = status ? [...where, {type: 'equals', attribute: 'status', value: status}] : where;
                    await collection.fetch({data: {select: 'id'}});
                    if (this.statusCounts === requests && collection.total >= 0) {
                        button.textContent = `${button.dataset.label} (${collection.total})`;
                    }
                }).catch(() => {});
            }
        }
    };
});
