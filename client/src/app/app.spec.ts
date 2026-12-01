import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';

@Component({template: '<h1>Example routed page</h1>'})
class RoutedPage {}

describe('App', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([{path: 'example', component: RoutedPage}])],
    });
  });

  it('hosts notifications and renders routed content in the shell', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/example');
    fixture.detectChanges();

    const shell: HTMLElement = fixture.nativeElement;
    expect(shell.querySelector('app-toast-container')).not.toBeNull();
    expect(shell.querySelector('router-outlet')).not.toBeNull();
    expect(shell.querySelector('h1')?.textContent).toBe('Example routed page');
  });
});
