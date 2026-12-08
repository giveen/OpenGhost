(() => {
'use strict';

// The sidebar's temporary-chat button: an eye, like the add button beside it an IconButton with the same press.
class TempButton extends IconButton {
 constructor() {
  super(Glyphs.eye, {});
 }
 defaultLabel() { return I18n.t('chat.temporary.new'); }
 activate(e) { this.dispatchEvent(new CustomEvent('temp', { bubbles: true, composed: true, detail: { keyboard: e.detail === 0 } })); }
}
if (!customElements.get('temp-button')) customElements.define('temp-button', TempButton);
})();
