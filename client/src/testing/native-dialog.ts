// jsdom does not implement native modal presentation. Browser checks cover top-layer behavior.
export function stubNativeDialogs(): () => void {
  const prototype = HTMLDialogElement.prototype;
  const showModal = Object.getOwnPropertyDescriptor(prototype, 'showModal');
  const close = Object.getOwnPropertyDescriptor(prototype, 'close');
  const openers = new WeakMap<HTMLDialogElement, HTMLElement>();

  Object.defineProperties(prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        const opener = this.ownerDocument.activeElement;
        if (opener instanceof HTMLElement) {
          openers.set(this, opener);
        }
        this.open = true;
        this.querySelector<HTMLElement>('[autofocus]')?.focus();
      }
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = false;
        openers.get(this)?.focus();
      }
    }
  });

  return () => {
    if (showModal) Object.defineProperty(prototype, 'showModal', showModal);
    else Reflect.deleteProperty(prototype, 'showModal');
    if (close) Object.defineProperty(prototype, 'close', close);
    else Reflect.deleteProperty(prototype, 'close');
  };
}
