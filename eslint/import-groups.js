// @ts-check
const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.join(__dirname, '..');

/** @type {import('eslint').Rule.RuleModule} */
module.exports = {
  meta: {
    type: 'layout',
    fixable: 'code',
    schema: [],
    messages: {
      order:
        'Group imports as Angular, external libraries, app values (functions, constants, types, services), then components.',
    },
  },
  create(context) {
    const filename = path.resolve(context.filename);

    return {
      Program(node) {
        const sourceCode = context.sourceCode;
        const imports = node.body.filter((statement) => statement.type === 'ImportDeclaration');
        if (imports.length === 0) {
          return;
        }

        const blockStart = imports[0].range[0];
        const blockEnd = imports[imports.length - 1].range[1];
        const chunks = imports.map((statement, index) => ({
          statement,
          index,
          text: importText(sourceCode, statement, index === 0 ? statement.range[0] : imports[index - 1].range[1]),
        }));
        const expected = chunks
          .slice()
          .sort((a, b) => compareImports(filename, a, b))
          .reduce((lines, chunk, index, sorted) => {
            if (index > 0) {
              const previous = sorted[index - 1];
              if (groupFor(filename, previous.statement.source.value) !== groupFor(filename, chunk.statement.source.value)) {
                lines.push('');
              }
            }
            lines.push(chunk.text);
            return lines;
          }, /** @type {string[]} */ ([]))
          .join('\n');
        const actual = sourceCode.text.slice(blockStart, blockEnd);

        if (actual !== expected) {
          context.report({
            node: imports[0],
            messageId: 'order',
            fix: (fixer) => fixer.replaceTextRange([blockStart, blockEnd], expected),
          });
        }
      },
    };
  },
};

/**
 * @param {string} filename
 * @param {{ statement: import('estree').ImportDeclaration, index: number }} a
 * @param {{ statement: import('estree').ImportDeclaration, index: number }} b
 */
function compareImports(filename, a, b) {
  const sourceA = String(a.statement.source.value);
  const sourceB = String(b.statement.source.value);
  const groupA = groupFor(filename, sourceA);
  const groupB = groupFor(filename, sourceB);
  if (groupA !== groupB) {
    return groupA - groupB;
  }

  const bucketA = groupA === 2 && sourceA.startsWith('.') ? 1 : 0;
  const bucketB = groupB === 2 && sourceB.startsWith('.') ? 1 : 0;
  if (bucketA !== bucketB) {
    return bucketA - bucketB;
  }

  const byPath = sourceA.localeCompare(sourceB);
  return byPath === 0 ? a.index - b.index : byPath;
}

/**
 * 0 Angular, 1 external libraries, 2 app values, 3 components.
 * @param {string} filename
 * @param {string} source
 */
function groupFor(filename, source) {
  if (source.startsWith('@angular/')) {
    return 0;
  }
  if (source.startsWith('.') || source.startsWith('@/')) {
    return isComponentModule(filename, source) ? 3 : 2;
  }
  return 1;
}

/**
 * @param {string} filename
 * @param {string} source
 */
function isComponentModule(filename, source) {
  const resolved = resolveModule(filename, source);
  if (!resolved) {
    return false;
  }

  for (const candidate of [resolved, `${resolved}.ts`]) {
    try {
      return /@Component\s*\(/.test(fs.readFileSync(candidate, 'utf8'));
    } catch {
      // Try the .ts suffix next.
    }
  }
  return false;
}

/**
 * @param {string} filename
 * @param {string} source
 */
function resolveModule(filename, source) {
  if (source.startsWith('@/')) {
    return path.normalize(path.join(projectRoot, 'src/app', source.slice(2)));
  }
  if (source.startsWith('.')) {
    return path.normalize(path.resolve(path.dirname(filename), source));
  }
  return null;
}

/**
 * Keeps a comment that sits on the line above an import with that import.
 * @param {import('eslint').SourceCode} sourceCode
 * @param {import('estree').ImportDeclaration} statement
 * @param {number} floor
 */
function importText(sourceCode, statement, floor) {
  let start = statement.range[0];
  for (const comment of sourceCode.getCommentsBefore(statement).reverse()) {
    if (comment.range[0] < floor) {
      break;
    }
    const gap = sourceCode.text.slice(comment.range[1], start);
    if (gap.includes('\n\n') || !/^[\t ]*(?:\n[\t ]*)?$/.test(gap)) {
      break;
    }
    start = comment.range[0];
  }
  return sourceCode.text.slice(start, statement.range[1]).trim();
}
