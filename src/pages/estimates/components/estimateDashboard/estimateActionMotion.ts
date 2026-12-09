export function attachEstimateActionMotion(actions: HTMLDivElement) {
  const buttons = [...actions.querySelectorAll('button')];
  let hoveredButton: HTMLButtonElement | undefined;
  let hoverTimer = 0;
  let pointedButton: HTMLButtonElement | undefined;
  let focusedButton: HTMLButtonElement | undefined;
  let tappedButton: HTMLButtonElement | undefined;
  let pinnedRow: HTMLElement | undefined;
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const timing = getComputedStyle(actions);
  const hoverDelay = parseFloat(timing.getPropertyValue('--hover-delay'));
  const labelDuration = parseFloat(timing.getPropertyValue('--expand-duration'));
  const slideDuration = parseFloat(timing.getPropertyValue('--slide-duration'));
  const rippleStep = parseFloat(timing.getPropertyValue('--ripple-step'));
  let hoverFrame = 0;
  let rippleTimer = 0;
  let rippleAnimations: Animation[] = [];
  let lastPointer: { x: number; y: number } | undefined;
  const events = new AbortController();
  const listenerOptions = { signal: events.signal };
  let activeButton: HTMLButtonElement | undefined;

  function render() {
    const next = pointedButton ?? focusedButton ?? tappedButton;
    if (next === activeButton) return;
    if (next) actions.removeAttribute('data-hover-restoring');
    activeButton?.removeAttribute('data-active');
    next?.setAttribute('data-active', '');
    actions.toggleAttribute('data-active', Boolean(next));
    activeButton = next;
  }

  function clearPin() {
    cancelAnimationFrame(hoverFrame);
    clearTimeout(rippleTimer);
    rippleAnimations.forEach(animation => animation.cancel());
    rippleAnimations = [];
    actions.removeAttribute('data-ripple-pending');
    actions.removeAttribute('data-ripple-layout');
    pointedButton?.removeAttribute('data-expand-left');
    if (pinnedRow) {
      pinnedRow.setAttribute('data-returning', '');
      pinnedRow.style.removeProperty('--hover-offset');
      pinnedRow = undefined;
    }
  }

  function animateNeighbors(button: HTMLButtonElement, originalPositions: DOMRect[], duration: number, stagger: number) {
    const origin = buttons.indexOf(button);
    buttons.forEach((action, index) => {
      if (action === button) return;
      const destination = action.getBoundingClientRect();
      const x = originalPositions[index].left - destination.left;
      const y = originalPositions[index].top - destination.top;
      if (Math.abs(x) < 0.1 && Math.abs(y) < 0.1) return;
      const delay = (Math.abs(index - origin) - 1) * stagger;
      rippleAnimations.push(action.animate(
        [{ translate: x + 'px ' + y + 'px' }, { translate: '0px 0px' }],
        { delay, duration, easing: 'cubic-bezier(0.22, 0.68, 0.32, 1)', fill: 'backwards' }
      ));
    });
  }

  function pin(button: HTMLButtonElement, left: number, previousPositions?: DOMRect[]) {
    const group = button.closest<HTMLElement>('.estimate-action-group') ?? actions;
    const row = getComputedStyle(group).display === 'contents' ? actions : group;
    const icon = button.firstElementChild ?? button;
    const currentOffset = Number.parseFloat(getComputedStyle(row).translate) || 0;
    const right = row.getBoundingClientRect().right - currentOffset;
    const rowButtons = [...row.querySelectorAll('button')];
    const trailingCount = rowButtons.length - rowButtons.indexOf(button) - 1;
    const style = getComputedStyle(button);
    const padding = Number.parseFloat(style.getPropertyValue('--action-padding'));
    const collapsedWidth = 22 + 2 * padding;
    const expandedRight = left + 20 + 1 + padding +
      Number.parseFloat(style.getPropertyValue('--label-width')) + 7 +
      trailingCount * (collapsedWidth + 6);

    pinnedRow = row;
    row.style.setProperty('--hover-offset', currentOffset + 'px');
    row.removeAttribute('data-returning');
    button.toggleAttribute('data-expand-left', expandedRight > right + 1);
    if (motion.matches) {
      const widths = buttons.map(action => getComputedStyle(action, '::after').inlineSize);
      buttons.forEach((action, index) => action.style.setProperty('--starting-width', widths[index]));
      actions.setAttribute('data-ripple-pending', '');
    }
    render();

    function alignIcon() {
      const offset = Number.parseFloat(getComputedStyle(row).translate) || 0;
      const correction = left - icon.getBoundingClientRect().left;
      row.style.setProperty('--hover-offset', (offset + correction) + 'px');
    }

    function holdPosition() {
      alignIcon();
      if (row.getAnimations({ subtree: true }).some(animation => animation.playState === 'running')) {
        hoverFrame = requestAnimationFrame(holdPosition);
      }
    }
    holdPosition();

    if (!motion.matches) return;
    if (previousPositions) animateNeighbors(button, previousPositions, labelDuration, 0);

    rippleTimer = window.setTimeout(() => {
      const originalPositions = buttons.map(action => action.getBoundingClientRect());
      cancelAnimationFrame(hoverFrame);
      rippleAnimations.forEach(animation => animation.cancel());
      rippleAnimations = [];
      actions.setAttribute('data-ripple-layout', '');
      actions.removeAttribute('data-ripple-pending');
      alignIcon();
      animateNeighbors(button, originalPositions, slideDuration, rippleStep);
      holdPosition();
    }, labelDuration);
  }

  function restoreHover() {
    if (!pointedButton) return;
    actions.setAttribute('data-hover-restoring', '');
    clearPin();
    pointedButton = undefined;
    render();
  }

  function setHoveredButton(button?: HTMLButtonElement, withinRow = false) {
    if (button === hoveredButton && (button || withinRow)) return;
    clearTimeout(hoverTimer);
    hoveredButton?.removeAttribute('data-hovered');
    hoveredButton = button;
    hoveredButton?.setAttribute('data-hovered', '');

    if (!button) {
      if (withinRow) hoverTimer = window.setTimeout(restoreHover, hoverDelay);
      else restoreHover();
      return;
    }
    if (button === pointedButton) return;

    hoverTimer = window.setTimeout(() => {
      if (!lastPointer) return;
      const target = document.elementFromPoint(lastPointer.x, lastPointer.y);
      if (button.disabled || !button.contains(target)) {
        setHoveredButton(undefined, actions.contains(target));
        return;
      }
      const iconLeft = button.firstElementChild?.getBoundingClientRect().left ?? button.getBoundingClientRect().left;
      const previousPositions = pointedButton ? buttons.map(action => action.getBoundingClientRect()) : undefined;
      clearPin();
      pointedButton = button;
      pin(button, iconLeft, previousPositions);
    }, hoverDelay);
  }

  document.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch' || !(event.target instanceof Element)) return;
    const { clientX: x, clientY: y } = event;
    if (lastPointer?.x === x && lastPointer.y === y) return;
    lastPointer = { x, y };
    const withinRow = actions.contains(event.target);
    const button = withinRow ? event.target.closest<HTMLButtonElement>('button') : null;
    setHoveredButton(button && !button.disabled ? button : undefined, withinRow);
  }, listenerOptions);
  document.addEventListener('pointerout', event => {
    if (event.pointerType !== 'touch' && event.relatedTarget === null) {
      lastPointer = undefined;
      setHoveredButton();
    }
  }, listenerOptions);
  window.addEventListener('blur', () => {
    lastPointer = undefined;
    setHoveredButton();
  }, listenerOptions);
  actions.addEventListener('focusin', event => {
    if (!(event.target instanceof HTMLButtonElement) || !event.target.matches(':focus-visible')) return;
    focusedButton = event.target;
    setHoveredButton();
    lastPointer = tappedButton = undefined;
    render();
  }, listenerOptions);
  actions.addEventListener('focusout', () => {
    focusedButton = undefined;
    render();
  }, listenerOptions);

  let pointerType = '';
  document.addEventListener('pointerdown', event => {
    pointerType = event.pointerType;
    if (actions.contains(event.target as Node)) return;
    tappedButton = undefined;
    render();
  }, listenerOptions);
  actions.addEventListener('click', event => {
    if (!(event.target instanceof Element) || event.detail === 0) return;
    const button = event.target.closest<HTMLButtonElement>('button');
    const source = event instanceof PointerEvent ? event.pointerType || pointerType : pointerType;
    if (!button || source !== 'touch' || button === tappedButton) return;
    // Keep the first tap available for inspecting the label. A second tap runs the action.
    event.stopPropagation();
    setHoveredButton();
    focusedButton = lastPointer = undefined;
    tappedButton = button;
    render();
  }, { ...listenerOptions, capture: true });

  const measureLabels = () => {
    for (const button of buttons) {
      const label = button.querySelector('.estimate-action-label-text');
      if (label) button.style.setProperty('--label-width', label.getBoundingClientRect().width + 'px');
    }
  };
  measureLabels();
  actions.getBoundingClientRect();
  actions.setAttribute('data-ready', '');
  const labels = new ResizeObserver(measureLabels);
  for (const button of buttons) {
    const label = button.querySelector('.estimate-action-label-text');
    if (label) labels.observe(label);
  }

  return () => {
    events.abort();
    labels.disconnect();
    clearTimeout(hoverTimer);
    clearPin();
    actions.removeAttribute('data-ready');
    actions.removeAttribute('data-hover-restoring');
    actions.removeAttribute('data-active');
    for (const button of buttons) {
      button.removeAttribute('data-active');
      button.removeAttribute('data-hovered');
    }
  };
}
