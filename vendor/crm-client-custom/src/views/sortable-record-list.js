define('custom:views/sortable-record-list', ['views/record/list', 'ui'], function (RecordList, Ui) {
    return class extends RecordList {
        setupEventHandlers() {
            super.setupEventHandlers();
            this.addHandler('click', '.column-sort a[data-order]', (event, item) => {
                event.preventDefault();
                const heading = item.closest('th');
                heading.querySelector('button').focus();
                this.sortColumn(heading.dataset.name, item.dataset.order);
            });
        }

        afterRender() {
            super.afterRender();

            const headers = this.element.querySelectorAll('thead th.field-header-cell > a.sort');
            headers.forEach((link, index) => {
                const heading = link.parentElement;
                const field = link.dataset.name;
                const sorted = this.collection.orderBy === field;
                const direction = this.collection.order;
                if (sorted) heading.setAttribute('aria-sort', direction === 'asc' ? 'ascending' : 'descending');

                const dropdown = document.createElement('div');
                dropdown.className = 'dropdown column-sort';
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'btn btn-link btn-sm dropdown-toggle';
                button.dataset.toggle = 'dropdown';
                button.setAttribute('aria-expanded', 'false');
                button.style.cssText = 'width: 100%; padding: 0; text-align: inherit; white-space: normal';
                const caret = document.createElement('span');
                caret.className = 'caret';
                caret.setAttribute('aria-hidden', 'true');
                button.append(link.textContent, ' ', caret);
                const sortIndicator = link.nextElementSibling;
                if (sorted && sortIndicator?.classList.contains('fas')) {
                    button.append(' ', sortIndicator);
                }

                const menu = document.createElement('ul');
                menu.className = 'dropdown-menu' + (index >= headers.length / 2 ? ' dropdown-menu-right' : '');
                for (const [order, label] of [['asc', 'По возрастанию'], ['desc', 'По убыванию']]) {
                    const row = document.createElement('li');
                    const item = document.createElement('a');
                    item.href = '#';
                    item.dataset.order = order;
                    item.textContent = label;
                    if (sorted && direction === order) {
                        row.classList.add('active');
                        item.setAttribute('aria-current', 'true');
                    }
                    row.append(item);
                    menu.append(row);
                }
                dropdown.append(button, menu);
                link.replaceWith(dropdown);
                if (this.focusSortField === field) button.focus({preventScroll: true});
            });
            this.focusSortField = null;
        }

        async sortColumn(orderBy, order) {
            this.collection.abortLastFetch();
            this.collection.offset = 0;
            this.collection.setOrder(orderBy, order);
            this.collection.trigger('order-changed');
            this.focusSortField = orderBy;
            Ui.notifyWait();
            try {
                await this.collection.fetch({maxSize: this.collection.maxSize});
                this.trigger('sort', {orderBy, order});
                Ui.notify(false);
            } catch {
                // EspoCRM handles request errors.
            }
        }
    };
});
