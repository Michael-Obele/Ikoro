// id bumps on every show so SnackbarHost remounts and replays identical text.
class SnackbarState {
	message = $state('');
	open = $state(false);
	id = $state(0);
}

export const snackbar = new SnackbarState();

export function showSnackbar(message: string): void {
	snackbar.message = message;
	snackbar.id += 1;
	snackbar.open = true;
}
