// @vitest-environment jsdom
/**
 * Guards the search screen's behaviour: one case-insensitive keyword over title
 * and notes, open + completed rows, an honest result count, and a clear path out
 * of a no-hit query. Seeded through `#lib/db/repo` against the single liveTasks()
 * subscription — a second svelte-idb connection would never see these writes.
 */
import 'fake-indexeddb/auto';
import './material-jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { db } from '#lib/db/schema';
import { createList, createTask, updateTask } from '#lib/db/repo';
import { liveTasks } from '#lib/stores/view';
import SearchPage from '../src/routes/search/+page.svelte';

async function seed() {
	await db.tasks.clear();
	await db.lists.clear();
	await vi.waitFor(() => expect(liveTasks()).toHaveLength(0));

	const list = await createList('Errands');
	await createTask({ listId: list.id, title: 'Buy oat milk', notes: 'Semi-skimmed for now' });
	await createTask({ listId: list.id, title: 'Call Mum', notes: 'Ask about oat cake recipe' });
	await createTask({ listId: list.id, title: 'Walk the dog', notes: null });
	await createTask({ listId: list.id, title: 'Fix the gate', notes: 'Hinge is loose' });
	const done = await createTask({ listId: list.id, title: 'Oat the town' });
	await updateTask(done.id, { completedAt: '2026-12-29T10:00:00.000Z' });
	await vi.waitFor(() =>
		expect(liveTasks().find((t) => t.id === done.id)?.completedAt).toBe('2026-12-29T10:00:00.000Z')
	);
}

beforeEach(async () => {
	await db.tasks.clear();
	await db.lists.clear();
	await vi.waitFor(() => expect(liveTasks()).toHaveLength(0));
});

afterEach(cleanup);

async function type(value: string) {
	const input = document.querySelector('m-text-field')?.shadowRoot?.querySelector('input');
	if (!input) throw new Error('material TextField input not found');
	await fireEvent.input(input, { target: { value } });
}

describe('Search page', () => {
	it('invites typing before a query and does not list tasks eagerly', () => {
		render(SearchPage);
		expect(screen.getByText('Type to search your tasks')).toBeTruthy();
		expect(screen.queryByText(/results?/)).toBeNull();
		expect(screen.queryByText('Buy oat milk')).toBeNull();
	});

	it('matches a case-insensitive keyword in titles AND notes, including completed tasks', async () => {
		await seed();
		const { container } = render(SearchPage);

		await type('OAT');

		expect(screen.getByText('3 results')).toBeTruthy();
		expect(container.querySelectorAll('ul li')).toHaveLength(3);
		expect(screen.getByText('Buy oat milk').getAttribute('data-done')).toBe('false');
		expect(screen.getByText('Call Mum')).toBeTruthy();
		expect(screen.getByText('Oat the town').getAttribute('data-done')).toBe('true');
		expect(screen.queryByText('Fix the gate')).toBeNull();
		expect(screen.queryByText('Walk the dog')).toBeNull();
	});

	it('narrows on notes alone and reports a singular count', async () => {
		await seed();
		const { container } = render(SearchPage);

		await type('hinge');

		expect(screen.getByText('1 result')).toBeTruthy();
		expect(container.querySelectorAll('ul li')).toHaveLength(1);
		expect(screen.getByText('Fix the gate')).toBeTruthy();
		expect(screen.queryByText('Buy oat milk')).toBeNull();
	});

	it('shows nothing matches with a clear button, and clearing restores search', async () => {
		await seed();
		const { container } = render(SearchPage);

		await type('zzzz');

		expect(screen.getByText("Nothing matches 'zzzz'")).toBeTruthy();
		expect(screen.getByText('0 results')).toBeTruthy();
		expect(container.querySelectorAll('ul li')).toHaveLength(0);

		await fireEvent.click(screen.getByText('Clear search'));

		expect(screen.getByText('Type to search your tasks')).toBeTruthy();
		expect(screen.queryByText(/results?/)).toBeNull();
		expect((document.querySelector('m-text-field') as { value?: unknown })?.value).toBe('');

		await type('milk');
		expect(screen.getByText('1 result')).toBeTruthy();
		expect(screen.getByText('Buy oat milk')).toBeTruthy();
	});

	it('opens the shared task sheet when a result is tapped', async () => {
		await seed();
		render(SearchPage);

		await type('oat');
		await fireEvent.click(screen.getByText('Buy oat milk'));

		expect(document.querySelector('m-bottom-sheet')?.hasAttribute('open')).toBe(true);
	});
});
