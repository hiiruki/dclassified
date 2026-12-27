export default {
	extends: ['@commitlint/config-conventional'],
	rules: {
		'type-enum': [
			2,
			'always',
			['feat', 'fix', 'perf', 'refactor', 'style', 'docs', 'test', 'build', 'ci', 'chore', 'revert']
		],
		'scope-enum': [
			2,
			'always',
			['map', 'hud', 'search', 'record', 'data', 'pipeline', 'a11y', 'seo', 'deps', 'release']
		],
		'header-max-length': [2, 'always', 72],
		'subject-full-stop': [2, 'never', '.']
	}
};
