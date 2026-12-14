import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Minimal Blade-inspired HTML template renderer supporting {{ var }}, @if/@endif, and @foreach/@endforeach. */
export class BladeEngine {
  render(template: string, data: Record<string, any> = {}): string {
    let output = template;

    // @foreach(item in items) ... @endforeach
    output = output.replace(
      /@foreach\s*\(\s*([a-zA-Z0-9_]+)\s+in\s+([a-zA-Z0-9_.]+)\s*\)([\s\S]*?)@endforeach/g,
      (_, itemName: string, listKey: string, body: string) => {
        const list = data[listKey];
        if (!Array.isArray(list)) return '';
        return list
          .map((item) => this.interpolate(body, { ...data, [itemName]: item }))
          .join('');
      }
    );

    // @if(cond) ... @endif
    output = output.replace(
      /@if\s*\(\s*([a-zA-Z0-9_.]+)\s*\)([\s\S]*?)@endif/g,
      (_, key: string, body: string) => (data[key] ? body : '')
    );

    return this.interpolate(output, data);
  }

  private interpolate(tpl: string, data: Record<string, any>): string {
    return tpl.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_, key: string) => {
      const val = key.split('.').reduce<any>((acc, p) => (acc != null ? acc[p] : undefined), data);
      return escapeHtml(val === undefined || val === null ? '' : String(val));
    });
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class ViewFactory {
  private readonly engine = new BladeEngine();

  constructor(private readonly viewsDir: string) {}

  make(name: string, data: Record<string, any> = {}): string {
    const file = join(this.viewsDir, `${name.replace(/\./g, '/')}.vel.html`);
    const raw = readFileSync(file, 'utf8');
    return this.engine.render(raw, data);
  }
}
