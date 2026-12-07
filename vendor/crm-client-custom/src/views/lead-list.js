define('custom:views/lead-list', ['views/list'], function (ListView) {
    return class extends ListView {
        setup() {
            super.setup();
            this.statuses = ['', ...this.getMetadata().get('entityDefs.Lead.fields.status.options')];
            this.columnFilters = this.getStorage().get('state', 'leadColumnFilters') || {};
            const savedStatus = this.getStorage().get('state', 'leadStatus');
            this.setStatus(this.statuses.includes(savedStatus) ? savedStatus : '');
            this.listenTo(this.collection, 'sync', () => this.updateStatusCounts());
            this.listenTo(this.collection, 'change:status', (model, status, options) => {
                if (options?.sync && this.element?.isConnected) this.reloadLeadList();
            });
        }

        isActualForReuse() {
            // Editing a lead can change which tab contains it while the list is closed.
            return false;
        }

        applyStoredSorting() {
            this.collection.resetOrderToDefault();
        }

        prepareRecordViewOptions(options) {
            options.getColumnFilter = field => field === 'status'
                ? (this.status ? {value: this.status} : null)
                : this.columnFilters[field];
            options.setColumnFilter = (field, filter) => this.setColumnFilter(field, filter);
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
                button.onclick = () => this.selectStatus(status);
                bar.append(button);
                return [status, button];
            }));
            host.before(bar);
            this.columnFilterBar = document.createElement('div');
            this.columnFilterBar.className = 'lead-column-filters';
            this.columnFilterBar.setAttribute('role', 'group');
            this.columnFilterBar.setAttribute('aria-label', 'Активные фильтры столбцов');
            host.after(this.columnFilterBar);
            this.updateStatusButtons();
            this.renderColumnFilters();
            if (this.collection.isFetched) this.updateStatusCounts();
        }

        setStatus(status) {
            this.status = status;
            this.statusCondition = status ? {type: 'equals', attribute: 'status', value: status} : null;
            this.updateWhere();
        }

        selectStatus(status) {
            this.setStatus(status);
            this.getStorage().set('state', 'leadStatus', status);
            this.updateStatusButtons();
            this.reloadLeadList();
        }

        updateWhere() {
            this.collection.whereAdditional = Object.values(this.columnFilters).map(filter => filter.condition);
            if (this.statusCondition) this.collection.whereAdditional.push(this.statusCondition);
        }

        setColumnFilter(field, filter) {
            if (field === 'status') {
                this.selectStatus(filter?.value || '');
                return;
            }
            if (filter) this.columnFilters[field] = filter;
            else delete this.columnFilters[field];
            this.getStorage().set('state', 'leadColumnFilters', this.columnFilters);
            this.updateWhere();
            this.renderColumnFilters();
            this.reloadLeadList();
        }

        renderColumnFilters() {
            this.columnFilterBar.replaceChildren();
            for (const [field, filter] of Object.entries(this.columnFilters)) {
                const label = this.translate(field, 'fields', 'Lead');
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'btn btn-default btn-sm';
                button.textContent = `${label} · ${filter.label} ×`;
                button.setAttribute('aria-label', `Снять фильтр «${label} · ${filter.label}»`);
                button.onclick = () => {
                    this.setColumnFilter(field, null);
                    (this.columnFilterBar.querySelector('button') || this.element.querySelector('.text-filter'))
                        ?.focus({preventScroll: true});
                };
                this.columnFilterBar.append(button);
            }
        }

        reloadLeadList() {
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
