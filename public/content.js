(function () {
    const TOOLBAR_CSS = `
    .linked-toolbar-btn {
        background-color: #e6e6e6;
        color: #6f6f6f;
      font-weight: bold;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      padding: 4px 10px;
      font-size: 14px;
      margin-right: 5px;
    }
    .linked-toolbar {
      position: absolute;
      bottom: 0;
      right: 0;
      z-index: 9999;
      display: flex;
      align-items: center;
      background: white;
      border: 1px solid #ccc;
      padding: 4px;
      border-radius: 6px;
      box-shadow: 0 2px 6px rgba(0,0,0,0.2);
    }
    .linked-style-select {
      font-size: 14px;
      padding: 4px;
      border-radius: 4px;
      border: 1px solid #ccc;
    }
  `;

    // Editors we've already wired up, and shadow roots we're already observing.
    const wired = new WeakSet();
    const observed = new WeakSet();

    const applyFormatting = (text, variant, combinings = '') => {
        try {
            return toUnicodeVariant(text, variant, combinings);
        } catch (e) {
            console.error('Formatting error:', e);
            return text;
        }
    };

    // Styles are encapsulated inside shadow DOM, so the toolbar CSS must live in
    // the same root as the toolbar: the shadow root when the editor is shadowed,
    // otherwise document.head.
    const injectStyle = (root) => {
        const target = root instanceof ShadowRoot ? root : document.head;
        if (!target || target.querySelector('style[data-linked-formatter]')) return;
        const style = document.createElement('style');
        style.setAttribute('data-linked-formatter', '');
        style.textContent = TOOLBAR_CSS;
        target.appendChild(style);
    };

    // window.getSelection() is unreliable across shadow boundaries; open shadow
    // roots in Blink expose their own getSelection().
    const selectionFor = (root) =>
        (root instanceof ShadowRoot && typeof root.getSelection === 'function')
            ? root.getSelection()
            : window.getSelection();

    // Replace the current selection inside `editor` with transform(selectedText).
    const transformSelection = (editor, transform) => {
        const root = editor.getRootNode();
        const selection = selectionFor(root);
        if (!selection || !selection.rangeCount) return;
        const range = selection.getRangeAt(0);
        if (!editor.contains(range.commonAncestorContainer)) return;
        const selectedText = selection.toString();
        if (!selectedText.trim()) return;

        const styled = transform(selectedText);
        if (styled == null) return;

        range.deleteContents();
        range.insertNode(document.createTextNode(styled));

        selection.removeAllRanges();
        const newRange = document.createRange();
        newRange.setStartAfter(editor.lastChild);
        newRange.collapse(true);
        selection.addRange(newRange);

        editor.dispatchEvent(new Event('input', {bubbles: true}));
    };

    const injectToolbar = (holder, editor) => {
        if (!holder || holder.closest('.linked-toolbar-wrapper')) return;

        const wrapper = document.createElement('div');
        wrapper.className = 'linked-toolbar-wrapper';
        wrapper.style.position = 'relative';

        const parent = holder.parentElement;
        if (!parent) return;
        parent.insertBefore(wrapper, holder);
        wrapper.appendChild(holder);

        const toolbar = document.createElement('div');
        toolbar.className = 'linked-toolbar';

        const formats = [
            {label: 'B', variant: 'bold'},
            {label: 'I', variant: 'italic'},
            {label: 'U', variant: 'italic', combinings: 'underline'},
            {label: 'S', variant: 'italic', combinings: 'strike'}
        ];

        formats.forEach(({label, variant, combinings}) => {
            const btn = document.createElement('button');
            btn.className = 'linked-toolbar-btn';
            btn.innerText = label;
            btn.onclick = () => {
                transformSelection(editor, (text) => applyFormatting(text, variant, combinings));
            };
            toolbar.appendChild(btn);
        });

        // Add dropdown with variant styles
        const dropdown = document.createElement('select');
        dropdown.className = 'linked-style-select';

        const variantOptions = {
            'Sans': 'sans',
            'Bold Sans': 'bold sans',
            'Italic Sans': 'italic sans',
            'Bold Italic Sans': 'bold italic sans',
            'Fullwidth': 'fullwidth',
            'Monospace': 'monospace',
            'Bold': 'bold',
            'Italic': 'italic',
            'Bold Italic': 'bold italic',
            'Script': 'script',
            'Bold Script': 'bold script',
            'Gothic': 'gothic',
            'Bold Gothic': 'gothic bold',
            'Double Struck': 'double'
        };

        const defaultOption = document.createElement('option');
        defaultOption.innerText = '🎨 Select Style';
        defaultOption.disabled = true;
        defaultOption.selected = true;
        dropdown.appendChild(defaultOption);

        for (const [name, value] of Object.entries(variantOptions)) {
            const opt = document.createElement('option');
            opt.value = value;
            opt.innerText = applyFormatting(name, value);
            dropdown.appendChild(opt);
        }

        dropdown.onchange = () => {
            const variant = dropdown.value;
            transformSelection(editor, (text) =>
                applyFormatting(reverseUnicodeVariant(text), variant));
            dropdown.selectedIndex = 0;
        };

        toolbar.appendChild(dropdown);
        wrapper.insertBefore(toolbar, holder);
    };

    const onKeydown = (e) => {
        const editor = e.currentTarget;
        const isMac = navigator.platform.toUpperCase().includes('MAC');
        const isMod = isMac ? e.metaKey : e.ctrlKey;
        if (!isMod) return;
        const key = e.key.toLowerCase();

        if (key === 'b') {
            e.preventDefault();
            transformSelection(editor, (t) => applyFormatting(reverseUnicodeVariant(t), 'bold'));
        } else if (key === 'i') {
            e.preventDefault();
            transformSelection(editor, (t) => applyFormatting(reverseUnicodeVariant(t), 'italic'));
        } else if (key === 'u') {
            e.preventDefault();
            transformSelection(editor, (t) => applyFormatting(reverseUnicodeVariant(t), 'italic', 'underline'));
        }
    };

    const wire = (editor) => {
        if (wired.has(editor)) return;
        wired.add(editor);

        const root = editor.getRootNode();
        injectStyle(root);

        const header = root.querySelector('#share-to-linkedin-modal__header');
        injectToolbar(header || editor.parentElement, editor);

        editor.addEventListener('keydown', onKeydown);
        console.log('[Linked Formatter] editor wired', root instanceof ShadowRoot ? '(shadow DOM)' : '(light DOM)');
    };

    const EDITOR_SELECTOR = '.ql-editor[contenteditable="true"]';

    // LinkedIn now renders the share modal inside this host's open shadow root.
    const interopShadow = () => {
        const host = document.getElementById('interop-outlet');
        return host && host.shadowRoot ? host.shadowRoot : null;
    };

    const observeShadow = (shadow) => {
        if (!shadow || observed.has(shadow)) return;
        observed.add(shadow);
        new MutationObserver(schedule).observe(shadow, {childList: true, subtree: true});
    };

    // Resilience fallback: walk all open shadow roots (only used if the known
    // host id ever changes).
    const deepFindEditor = (scope) => {
        const direct = scope.querySelector(EDITOR_SELECTOR);
        if (direct) return direct;
        for (const el of scope.querySelectorAll('*')) {
            if (el.shadowRoot) {
                observeShadow(el.shadowRoot);
                const found = deepFindEditor(el.shadowRoot);
                if (found) return found;
            }
        }
        return null;
    };

    const run = () => {
        const shadow = interopShadow();
        observeShadow(shadow);

        let editor = shadow && shadow.querySelector(EDITOR_SELECTOR);
        if (!editor) editor = document.querySelector(EDITOR_SELECTOR);
        if (!editor && !shadow) editor = deepFindEditor(document); // host renamed / reverted

        if (editor) wire(editor);
    };

    // Coalesce mutation bursts into one pass per frame.
    let scheduled = false;
    function schedule() {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(() => {
            scheduled = false;
            run();
        });
    }

    new MutationObserver(schedule).observe(document.body, {childList: true, subtree: true});
    schedule();

    console.log('[Linked Formatter] shadow-aware toolbar ready 🚀');
})();
