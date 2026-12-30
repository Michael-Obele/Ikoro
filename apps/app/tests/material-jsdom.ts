/**
 * jsdom lacks ElementInternals.setFormValue, which material's form-associated
 * elements call on build. Importing this module (side effect) before rendering
 * a component that uses material/svelte elements installs a permissive stub.
 * Component test files for migrated surfaces import it first.
 */
const internalsStub = new Proxy(
	{ setFormValue() {}, setValidity() {}, form: null, validity: {}, validationMessage: '' },
	{ get: (t, p) => (p in t ? (t as Record<string, unknown>)[p as string] : () => {}) }
);
if (typeof HTMLElement !== 'undefined') {
	HTMLElement.prototype.attachInternals = () => internalsStub as never;
}
export {};
