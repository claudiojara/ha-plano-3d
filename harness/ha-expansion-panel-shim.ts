/**
 * Harness-only stand-in for Home Assistant's <ha-expansion-panel> (absent outside HA), so the editor's
 * folding sections show as they do in HA's card editor: an outlined box whose header toggles the content and
 * fires `expanded-changed` ({ expanded }). Never part of the card bundle; without it the editor uses <details>.
 */
import { LitElement, css, html } from "lit";

class ExpansionPanelShim extends LitElement {
  static properties = { header: {}, expanded: { type: Boolean, reflect: true }, outlined: { type: Boolean, reflect: true } };
  declare header: string;
  declare expanded: boolean;
  declare outlined: boolean;

  constructor() {
    super();
    this.header = "";
    this.expanded = false;
    this.outlined = false;
  }

  private toggle() {
    this.expanded = !this.expanded;
    this.dispatchEvent(new CustomEvent("expanded-changed", { detail: { expanded: this.expanded }, bubbles: true, composed: true }));
  }

  render() {
    return html`<button class="top" aria-expanded=${this.expanded ? "true" : "false"} @click=${this.toggle}>
        <span>${this.header}</span><span class="chev" aria-hidden="true"></span>
      </button>
      ${this.expanded ? html`<div class="container"><slot></slot></div>` : null}`;
  }

  static styles = css`
    :host {
      display: block;
    }
    :host([outlined]) {
      border: 1px solid var(--divider-color, rgba(127, 127, 127, 0.3));
      border-radius: 12px;
    }
    .top {
      width: 100%;
      min-height: 48px;
      display: flex;
      align-items: center;
      padding: 0 12px;
      border: none;
      background: none;
      color: inherit;
      font: 500 14px/1.2 system-ui, sans-serif;
      cursor: pointer;
      text-align: left;
    }
    .chev {
      margin-left: auto;
      width: 8px;
      height: 8px;
      border-right: 2px solid currentColor;
      border-bottom: 2px solid currentColor;
      transform: rotate(45deg);
      opacity: 0.6;
    }
    :host([expanded]) .chev {
      transform: rotate(225deg);
    }
  `;
}

if (!customElements.get("ha-expansion-panel")) customElements.define("ha-expansion-panel", ExpansionPanelShim);
