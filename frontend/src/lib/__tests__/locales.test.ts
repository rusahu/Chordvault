import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { locale } from '../i18n';

const root = resolve(__dirname, '../..');
const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
  .filter(file => /\.tsx?$/.test(file) && !/(^|\/)(__tests__|test)\/|\.(test|spec|d)\.tsx?$/.test(file))
  .map(file => join(root, file));
const program = ts.createProgram(files, { noLib: true, noResolve: true, target: ts.ScriptTarget.Latest });
const checker = program.getTypeChecker();
const labelNames = new Set([
  'aria-label', 'aria-description', 'ariaLabel', 'alt', 'title', 'label', 'description', 'placeholder',
  'nothingFoundMessage', 'text', 'message', 'confirm', 'cancel', 'group', 'children',
]);
const messageCalls = new Set(['toast', 'showStatusNotification', 'confirmAction', 'setError', 'setShellError', 'exportPdf']);
const used = new Set<string>();
const hardcoded: string[] = [];

// Follow values that can reach the UI, without treating conditions or function arguments as labels.
function checkLabel(node?: ts.Node) {
  if (!node) return;
  if (ts.isJsxExpression(node) || ts.isParenthesizedExpression(node)) return checkLabel(node.expression);
  if (ts.isIdentifier(node)) {
    const declaration = checker.getSymbolAtLocation(node)?.valueDeclaration;
    if (declaration && ts.isVariableDeclaration(declaration) && declaration.initializer &&
        ts.isStringLiteralLike(declaration.initializer)) checkLabel(declaration.initializer);
  } else if (ts.isConditionalExpression(node)) {
    checkLabel(node.whenTrue);
    checkLabel(node.whenFalse);
  } else if (ts.isBinaryExpression(node)) {
    const operator = node.operatorToken.getText();
    if (['+', '||', '??'].includes(operator)) checkLabel(node.left);
    if (['+', '||', '??', '&&'].includes(operator)) checkLabel(node.right);
  } else if (ts.isTemplateExpression(node)) {
    checkLabel(node.head);
    for (const { expression, literal } of node.templateSpans) {
      checkLabel(expression);
      checkLabel(literal);
    }
  } else if (ts.isJsxText(node) || ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) {
    if (!/\p{L}/u.test(node.text) || /^#[a-f0-9]{3,8}$/i.test(node.text)) return;
    const source = node.getSourceFile();
    const { line } = source.getLineAndCharacterOfPosition(node.getStart());
    hardcoded.push(`${source.fileName.slice(root.length + 1)}:${line + 1}  ${node.text.trim()}`);
  }
}

function visit(node: ts.Node) {
  if (ts.isJsxElement(node) || ts.isJsxFragment(node)) {
    const code = ts.isJsxElement(node) && ['Code', 'code'].includes(node.openingElement.tagName.getText());
    if (!code) node.children.forEach(checkLabel);
  } else if (ts.isJsxAttribute(node) || ts.isPropertyAssignment(node)) {
    const name = ts.isStringLiteral(node.name) ? node.name.text : node.name.getText();
    if (labelNames.has(name)) checkLabel(node.initializer);
  } else if (ts.isNewExpression(node) && ['ApiError', 'DOMException'].includes(node.expression.getText())) {
    checkLabel(node.arguments?.[0]);
  } else if (ts.isCallExpression(node)) {
    const name = node.expression.getText();
    const [first, second] = node.arguments;
    if (name === 't' || name === 'tReplace') {
      if (first && ts.isStringLiteralLike(first)) used.add(first.text);
      if (name === 't') checkLabel(second);
    }
    if (messageCalls.has(name)) checkLabel(first);
    if (['notifyError', 'errorMessage', 'responseError'].includes(name)) checkLabel(second);
  }
  ts.forEachChild(node, visit);
}

for (const source of program.getSourceFiles()) visit(source);

it('keeps interface text in the English locale', () => {
  expect(hardcoded).toEqual([]);
});

it('defines every literal key the app asks for', () => {
  expect([...used].filter(key => !locale[key])).toEqual([]);
});

it('has no unused keys except tags looked up by name', () => {
  expect(Object.keys(locale).filter(key => !used.has(key) && !key.startsWith('tag.'))).toEqual([]);
});
