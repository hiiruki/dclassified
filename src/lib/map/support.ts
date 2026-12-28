/** Cheap enough to run before the map library is requested. */
export function hasWebGL2(): boolean {
	const gl = document.createElement('canvas').getContext('webgl2');
	// Browsers cap the number of live contexts, so hand this one back at once.
	gl?.getExtension('WEBGL_lose_context')?.loseContext();
	return gl !== null;
}
