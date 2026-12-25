import type {Recipe} from '../types';
import type {PhotoEntry} from './photoArchive';
export type PhotoMatch = 'ready'|'existing'|'unmatched';
const normalized=(str:string)=>str.normalize('NFC').replace(/\s+/g,' ').trim();
export function matchPhoto(entry:Pick<PhotoEntry,'recipeId'|'title'>,recipe?:Recipe):PhotoMatch{
 if(!recipe||recipe.id!==entry.recipeId||recipe.deletedAt||!recipe.he?.title||normalized(recipe.he.title)!==normalized(entry.title))return 'unmatched';
 return recipe.image?'existing':'ready';
}
