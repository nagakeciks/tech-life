import {
  CHARACTER_APPEARANCE_OPTIONS,
  CharacterAppearance3DRepository,
  CharacterAppearance3DSession,
  appearanceOptionHex,
  type CharacterAppearance3D,
  type CharacterAppearanceField3D,
} from './CharacterAppearance3D';

type Preview = (appearance: Readonly<CharacterAppearance3D>) => void;

export interface CharacterCustomizer3DLifecycle {
  onOpen(): boolean;
  onClose(): void;
}

export class CharacterCustomizer3D {
  private panel?: HTMLElement;
  private enabled = true;

  constructor(
    private readonly session: CharacterAppearance3DSession,
    private readonly repository: CharacterAppearance3DRepository,
    private readonly preview: Preview,
    private readonly lifecycle?: CharacterCustomizer3DLifecycle,
  ) {}

  mount(parent: HTMLElement): void {
    if (this.panel) return;
    const panel = document.createElement('section');
    panel.id = 'wfh3d-customizer';
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'wfh3d-customizer-title');
    panel.dataset.testid = 'wfh3d-customizer';
    panel.innerHTML = this.template(this.session.draft());
    panel.addEventListener('change', this.onChange);
    panel.addEventListener('click', this.onClick);
    parent.appendChild(panel);
    this.panel = panel;
  }

  open(): void {
    if (!this.panel || !this.enabled) return;
    if (this.lifecycle && !this.lifecycle.onOpen()) return;
    this.sync(this.session.draft());
    this.setStatus('Changes preview live and remain local to this device.');
    this.panel.hidden = false;
    this.panel.querySelector<HTMLSelectElement>('select')?.focus();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled && this.panel && !this.panel.hidden) this.cancelAndClose();
  }

  destroy(): void {
    if (this.panel && !this.panel.hidden) this.lifecycle?.onClose();
    this.panel?.removeEventListener('change', this.onChange);
    this.panel?.removeEventListener('click', this.onClick);
    this.panel?.remove();
    this.panel = undefined;
  }

  private readonly onChange = (event: Event): void => {
    const select = event.target instanceof HTMLSelectElement ? event.target : undefined;
    const field = select?.dataset.field as CharacterAppearanceField3D | undefined;
    if (!field || !select) return;
    try {
      const draft = this.session.update(field, select.value);
      this.preview(draft);
      this.sync(draft);
      this.setStatus('Preview updated. Apply to keep this appearance.');
    } catch (error) {
      this.sync(this.session.draft());
      this.setStatus(error instanceof Error ? error.message : 'That appearance option is unavailable.');
    }
  };

  private readonly onClick = (event: MouseEvent): void => {
    const action = event.target instanceof Element
      ? event.target.closest<HTMLButtonElement>('[data-customizer-action]')?.dataset.customizerAction
      : undefined;
    if (action === 'cancel') this.cancelAndClose();
    if (action === 'reset') {
      const draft = this.session.resetDraft();
      this.preview(draft);
      this.sync(draft);
      this.setStatus('Default appearance previewed. Apply to save it.');
    }
    if (action === 'apply') {
      try {
        const applied = this.session.apply(this.repository);
        this.preview(applied);
        this.setStatus('Appearance saved on this device.');
        if (this.panel) this.panel.hidden = true;
        this.lifecycle?.onClose();
      } catch {
        this.setStatus('Appearance could not be saved on this device. Your preview is still available.');
      }
    }
  };

  private cancelAndClose(): void {
    this.preview(this.session.cancel());
    if (this.panel) this.panel.hidden = true;
    this.lifecycle?.onClose();
  }

  private sync(appearance: CharacterAppearance3D): void {
    if (!this.panel) return;
    for (const [field, value] of Object.entries(appearance)) {
      if (field === 'version') continue;
      const select = this.panel.querySelector<HTMLSelectElement>(`[data-field="${field}"]`);
      if (select) select.value = String(value);
    }
    for (const field of ['skinTone', 'hairColor', 'topColor', 'bottomColor'] as const) {
      const swatch = this.panel.querySelector<HTMLElement>(`[data-swatch="${field}"]`);
      if (swatch) swatch.style.background = appearanceOptionHex(field, appearance[field]);
    }
  }

  private setStatus(message: string): void {
    const status = this.panel?.querySelector<HTMLElement>('[data-role="customizer-status"]');
    if (status) status.textContent = message;
  }

  private template(appearance: CharacterAppearance3D): string {
    return `<header><div><span>3D CHARACTER</span><h2 id="wfh3d-customizer-title">Customize your look</h2><p>Preview approved colors and hair styles. Gameplay stats are unaffected.</p></div><button type="button" data-customizer-action="cancel" aria-label="Close character customizer">×</button></header>
      <div class="wfh3d-customizer-fields">
        ${colorField('skinTone', 'Skin tone', appearance.skinTone)}
        ${selectField('hairStyle', 'Hair style', appearance.hairStyle)}
        ${colorField('hairColor', 'Hair color', appearance.hairColor)}
        ${colorField('topColor', 'Top color', appearance.topColor)}
        ${colorField('bottomColor', 'Bottom color', appearance.bottomColor)}
      </div>
      <p class="wfh3d-customizer-status" data-role="customizer-status" aria-live="polite">Changes preview live and remain local to this device.</p>
      <footer><button type="button" data-customizer-action="reset">Reset</button><span></span><button type="button" data-customizer-action="cancel">Cancel</button><button type="button" class="primary" data-customizer-action="apply">Apply</button></footer>`;
  }
}

function colorField(
  field: 'skinTone' | 'hairColor' | 'topColor' | 'bottomColor',
  label: string,
  value: string,
): string {
  return `<label><span>${label}</span><div><i data-swatch="${field}" style="background:${appearanceOptionHex(field, value)}"></i>${optionsSelect(field, value)}</div></label>`;
}

function selectField(field: 'hairStyle', label: string, value: string): string {
  return `<label><span>${label}</span>${optionsSelect(field, value)}</label>`;
}

function optionsSelect(field: keyof typeof CHARACTER_APPEARANCE_OPTIONS, value: string): string {
  const options = CHARACTER_APPEARANCE_OPTIONS[field] as readonly { id: string; label: string }[];
  return `<select data-field="${field}" aria-label="${field}">${options.map((option) => `<option value="${option.id}"${option.id === value ? ' selected' : ''}>${option.label}</option>`).join('')}</select>`;
}
