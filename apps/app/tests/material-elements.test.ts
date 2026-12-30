// @vitest-environment jsdom
/**
 * Guards the material-in-jsdom seam: material/svelte elements mount under jsdom
 * (with the attachInternals stub), hosts + light-DOM text are queryable, and
 * roles live in shadow DOM so tests query by label/text/host, not getByRole.
 */
import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import Fixture from './material-spike-fixture.svelte';
import './material-jsdom';

describe('material elements in jsdom', () => {
	it('probes queries', () => {
		const { container } = render(Fixture);
		const out: Record<string, string> = {};
		const probe = (label: string, fn: () => unknown) => {
			try {
				out[label] = `OK ${String(fn())}`;
			} catch (e) {
				out[label] = `FAIL ${String(e).split('\n')[0].slice(0, 120)}`;
			}
		};
		probe('host m-switch', () => container.querySelector('m-switch')?.tagName);
		probe('getByRole switch', () => screen.getByRole('switch').tagName);
		probe('getByRole checkbox', () => screen.getByRole('checkbox').tagName);
		probe('getByRole button', () => screen.getByRole('button').tagName);
		probe('getByText button', () => screen.getByText('Spike button').tagName);
		probe('getByLabelText switch', () => screen.getByLabelText('Spike switch').tagName);
		probe('m-switch shadowRoot', () => !!container.querySelector('m-switch')?.shadowRoot);
		probe('m-switch aria-checked', () =>
			container.querySelector('m-switch')?.getAttribute('aria-checked')
		);
		probe('m-checkbox checked prop', () =>
			(container.querySelector('m-checkbox') as unknown as { checked?: unknown })?.checked
		);
		process.stdout.write('\nSPIKE-RESULTS ' + JSON.stringify(out, null, 1) + '\n');
		process.stdout.write('SPIKE-HTML ' + container.innerHTML.slice(0, 600) + '\n');
		expect(container.querySelector('m-switch')).toBeTruthy();
	});
});
