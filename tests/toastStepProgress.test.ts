import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StepProgress } from '../src/components/StepProgress';
import { toast, ToastViewport } from '../src/components/Toast';

function renderStep(props: Partial<React.ComponentProps<typeof StepProgress>> = {}) {
  return renderToStaticMarkup(
    React.createElement(StepProgress, {
      current: 2,
      total: 5,
      label: 'Current step',
      ...props
    })
  );
}

describe('StepProgress', () => {
  it('renders a progressbar with the current step, clamped values and padded counter', () => {
    const html = renderStep({ current: 2, total: 5 });
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuemin="1"');
    expect(html).toContain('aria-valuemax="5"');
    expect(html).toContain('aria-valuenow="2"');
    expect(html).toContain('aria-valuetext="Current step 2 / 5"');
    expect(html).toContain('<strong>02</strong> / 05');
    expect(html).toContain('40%');
    expect(html).toContain('--nw-step-pct:40%');
    expect(html).toContain('--nw-step-pct:40%');
  });

  it('clamps current below 1 and above total, and degrees total 0 safely', () => {
    expect(renderStep({ current: 0, total: 5 })).toContain('aria-valuenow="1"');
    const high = renderStep({ current: 9, total: 5 });
    expect(high).toContain('aria-valuenow="5"');
    expect(high).toContain('100%');
    const empty = renderStep({ current: 1, total: 0 });
    expect(empty).toContain('aria-valuemax="1"');
    expect(empty).toContain('100%');
  });
});

describe('Toast stack', () => {
  afterEach(() => {
    toast.clear();
    vi.useRealTimers();
  });

  it('renders a status toast with icon, title, description and close button', () => {
    toast.success('Join link copied', { description: 'Players land on the join screen.', key: 'copy' });
    const html = renderToStaticMarkup(React.createElement(ToastViewport, { closeLabel: 'Dismiss notification' }));
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('role="status"');
    expect(html).toContain('nw-toast--success');
    expect(html).toContain('Join link copied');
    expect(html).toContain('Players land on the join screen.');
    expect(html).toContain('aria-label="Dismiss notification"');
  });

  it('uses role alert for errors and renders an action button', () => {
    toast.error('Reconnect', {
      description: 'Session expired.',
      action: { label: 'Join again', onClick: () => {} }
    });
    const html = renderToStaticMarkup(React.createElement(ToastViewport));
    expect(html).toContain('role="alert"');
    expect(html).toContain('nw-toast--error');
    expect(html).toContain('>Join again</button>');
  });

  it('replaces a toast with the same key and keeps at most three stacked', () => {
    toast.error('First problem', { key: 'player' });
    toast.error('Second problem', { key: 'player' });
    let html = renderToStaticMarkup(React.createElement(ToastViewport));
    expect(html).not.toContain('First problem');
    expect(html.match(/nw-toast--error/g)).toHaveLength(1);

    toast.success('One');
    toast.success('Two');
    toast.success('Three');
    html = renderToStaticMarkup(React.createElement(ToastViewport));
    expect(html.match(/class="nw-toast /g)).toHaveLength(3);
    expect(html).not.toContain('Second problem');
    expect(html).toContain('Three');
  });

  it('dismisses with a leaving state and removes after the animation window', () => {
    vi.useFakeTimers();
    const id = toast.info('Saved');
    toast.dismiss(id);
    let html = renderToStaticMarkup(React.createElement(ToastViewport));
    expect(html).toContain('is-leaving');
    vi.advanceTimersByTime(250);
    html = renderToStaticMarkup(React.createElement(ToastViewport));
    expect(html).toBe('');
  });
});
