// @vitest-environment jsdom
import {it,expect} from 'vitest';
import {Session} from '../extension/content/session';
import {Repository,BrowserStorage} from '../extension/storage/store';
import {shortcutKey} from '../extension/shared/keyboard';
it('normalizes real keys and ignores missing, empty and non-string keyboard fields',()=>{
 expect(shortcutKey(new KeyboardEvent('keydown',{key:'D'}))).toBe('d');
 for(const key of [undefined,null,42,{},'']){const event=new Event('keydown');Object.defineProperty(event,'key',{value:key});expect(shortcutKey(event)).toBeNull();}
});
