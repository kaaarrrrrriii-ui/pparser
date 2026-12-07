define('custom:views/filterable-lead-list', ['views/record/list'], function (RecordList) {
    const emptyOperators = [['isNull', 'Не заполнено'], ['isNotNull', 'Заполнено']];
    const textOperators = [['contains', 'Содержит'], ['equals', 'Совпадает с'], ...emptyOperators];
    const numericOperators = [
        ['equals', 'Равно'], ['greaterThanOrEquals', 'Не меньше'],
        ['lessThanOrEquals', 'Не больше'], ...emptyOperators,
    ];

    function selectControl(label, items, selected) {
        const select = document.createElement('select');
        select.className = 'form-control';
        select.setAttribute('aria-label', label);
        for (const [value, text] of items) select.add(new Option(text, value));
        if (selected) select.value = selected;
        return select;
    }

    return class extends RecordList {
        afterRender() {
            super.afterRender();
            if (!this.options.getColumnFilter || !this.options.setColumnFilter) return;
            this.filterTracking?.abort();
            const model = this.collection.prepareModel();
            for (const link of this.element.querySelectorAll('thead th.field-header-cell > a.sort')) {
                const field = link.dataset.name;
                const label = link.textContent.trim();
                const type = model.getFieldType(field);
                const isNumeric = ['int', 'float'].includes(type);
                const isText = ['varchar', 'url', 'email', 'phone', 'text'].includes(type);
                if (!label || (!isNumeric && !isText && type !== 'enum')) {
                    link.replaceWith(label);
                    continue;
                }

                const current = this.options.getColumnFilter(field);
                const menu = document.createElement('form');
                menu.id = `lead-filter-${this.cid}-${field}`;
                menu.setAttribute('popover', 'auto');
                menu.setAttribute('aria-label', `Фильтр по столбцу «${label}»`);
                menu.className = 'column-filter-menu';

                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'btn btn-link btn-sm column-filter-toggle';
                button.setAttribute('popovertarget', menu.id);
                button.setAttribute('aria-label', `Фильтр по столбцу «${label}»`);
                button.setAttribute('aria-expanded', 'false');
                button.dataset.filtered = String(Boolean(current));
                button.title = current?.label ? `${label} · ${current.label}` : `Фильтр по столбцу «${label}»`;
                const icon = document.createElement('span');
                icon.className = 'fas fa-filter';
                icon.setAttribute('aria-hidden', 'true');
                button.append(label, ' ', icon);

                if (type === 'enum') {
                    const options = (model.getFieldParam(field, 'options') || []).filter(Boolean)
                        .map(value => [value, this.getLanguage().translateOption(value, field, 'Lead')]);
                    this.setupEnumFilter(menu, button, field, current, options);
                } else {
                    this.setupValueFilter(menu, button, field, type, current, isNumeric);
                }
                this.trackPopover(menu, button);
                const sortIndicator = link.nextElementSibling;
                if (sortIndicator?.classList.contains('fas')) sortIndicator.remove();
                link.replaceWith(button, menu);
                if (field === this.focusFilterField) button.focus({preventScroll: true});
            }
            this.focusFilterField = null;
        }

        setupEnumFilter(menu, button, field, current, options) {
            const select = selectControl('Значение фильтра', [['', 'Все значения'], ...options], current?.value);
            menu.append(select);
            this.addFilterActions(menu, button, field, current, () => {
                if (!select.value) return null;
                return {
                    value: select.value,
                    label: select.selectedOptions[0].textContent,
                    condition: {type: 'equals', attribute: field, value: select.value},
                };
            });
        }

        setupValueFilter(menu, button, field, type, current, isNumeric) {
            const usePhoneDigits = type === 'phone' && this.getConfig().get('phoneNumberNumericSearch');
            const storesEmptyStrings = ['varchar', 'url', 'text'].includes(type);
            const attribute = usePhoneDigits ? field + 'Numeric' : field;
            const operators = isNumeric ? numericOperators : textOperators;
            const operator = selectControl('Условие фильтра', operators, current?.operator);
            const input = document.createElement('input');
            input.className = 'form-control';
            input.type = type === 'phone' ? 'tel' : isNumeric ? 'number' : 'text';
            if (isNumeric) input.step = type === 'int' ? '1' : 'any';
            input.setAttribute('aria-label', 'Значение фильтра');
            input.placeholder = isNumeric ? 'Число' : 'Введите значение';
            input.value = current?.value ?? '';
            const updateInput = () => {
                input.hidden = emptyOperators.some(([type]) => type === operator.value);
                input.required = !input.hidden;
                input.setCustomValidity('');
            };
            operator.addEventListener('change', updateInput);
            input.addEventListener('input', () => input.setCustomValidity(''));
            updateInput();
            menu.append(operator, input);

            this.addFilterActions(menu, button, field, current, () => {
                const type = operator.value;
                const text = operator.selectedOptions[0].textContent;
                const value = input.value.trim();
                if (input.hidden) {
                    const condition = {type, attribute};
                    if (storesEmptyStrings) {
                        const isEmpty = type === 'isNull';
                        return {
                            operator: type,
                            label: text,
                            condition: {
                                type: isEmpty ? 'or' : 'and',
                                value: [condition, {type: isEmpty ? 'equals' : 'notEquals', attribute, value: ''}],
                            },
                        };
                    }
                    return {operator: type, label: text, condition};
                }
                const query = usePhoneDigits ? value.replace(/\D/g, '') : value;
                if (!query) {
                    input.setCustomValidity(usePhoneDigits ? 'Введите цифры телефонного номера' : 'Введите значение');
                    input.reportValidity();
                    return undefined;
                }
                return {
                    operator: type, value, label: `${text} ${value}`,
                    condition: {type, attribute, value: isNumeric ? Number(query) : query},
                };
            });
        }

        addFilterActions(menu, button, field, current, readFilter) {
            const actions = document.createElement('div');
            actions.className = 'column-filter-actions';
            const apply = document.createElement('button');
            apply.type = 'submit';
            apply.className = 'btn btn-primary btn-sm';
            apply.textContent = 'Применить';
            const clear = document.createElement('button');
            clear.type = 'button';
            clear.className = 'btn btn-default btn-sm';
            clear.textContent = 'Сбросить';
            clear.disabled = !current;
            actions.append(apply, clear);
            menu.append(actions);

            const commit = filter => {
                menu.hidePopover();
                button.focus({preventScroll: true});
                this.focusFilterField = field;
                this.options.setColumnFilter(field, filter);
            };
            menu.addEventListener('submit', event => {
                event.preventDefault();
                const filter = readFilter();
                if (filter !== undefined) commit(filter);
            });
            clear.addEventListener('click', () => commit(null));
        }

        trackPopover(menu, button) {
            let tracking;
            menu.addEventListener('toggle', event => {
                const open = event.newState === 'open';
                button.setAttribute('aria-expanded', String(open));
                tracking?.abort();
                if (!open) {
                    delete menu.dataset.positioned;
                    return;
                }
                this.filterTracking?.abort();
                tracking = new AbortController();
                this.filterTracking = tracking;

                const position = () => {
                    const anchor = button.getBoundingClientRect();
                    const width = document.documentElement.clientWidth;
                    const height = document.documentElement.clientHeight;
                    const gap = 6;
                    const below = anchor.bottom + gap;
                    const above = anchor.top - menu.offsetHeight - gap;
                    const top = below + menu.offsetHeight <= height - gap ? below : above;
                    menu.style.top = `${Math.max(gap, top)}px`;
                    menu.style.left = `${Math.max(gap, Math.min(anchor.left, width - menu.offsetWidth - gap))}px`;
                };
                position();
                menu.dataset.positioned = '';
                menu.querySelector('select').focus({preventScroll: true});
                window.addEventListener('scroll', position, {capture: true, signal: tracking.signal});
                window.addEventListener('resize', position, {signal: tracking.signal});
            });
        }

        onRemove() {
            this.filterTracking?.abort();
            super.onRemove();
        }
    };
});
