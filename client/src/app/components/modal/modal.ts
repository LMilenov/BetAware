import { Directive, ElementRef, OnDestroy, afterNextRender, inject } from '@angular/core';

@Directive({ selector: 'dialog[appModal]' })
export class Modal implements OnDestroy {
  private readonly dialog = inject<ElementRef<HTMLDialogElement>>(ElementRef).nativeElement;
  private readonly opener = this.dialog.ownerDocument.activeElement;

  constructor() {
    afterNextRender(() => this.dialog.showModal());
  }

  ngOnDestroy(): void {
    if (this.dialog.open) {
      this.dialog.close();
    }
    if (this.opener instanceof HTMLElement && this.opener.isConnected) {
      this.opener.focus({ preventScroll: true });
    }
  }
}
