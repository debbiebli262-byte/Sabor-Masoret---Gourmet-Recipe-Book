
import { Language, TranslationStrings, Category } from './types';

export const UI_STRINGS: Record<Language, TranslationStrings> = {
  [Language.HE]: {
    appName: 'Sabor & Masoret',
    addRecipe: 'הוספת מתכון חדש',
    title: 'שם המתכון',
    description: 'תיאור קצר',
    ingredients: 'מצרכים',
    instructions: 'אופן ההכנה',
    notes: 'הערות',
    oven: 'הוראות חימום בתנור',
    save: 'שמור מתכון',
    cancel: 'ביטול',
    generateImage: 'צור תמונה ב-AI',
    uploadImage: 'העלה תמונה',
    promptPlaceholder: 'תאר את המנה כדי ליצור תמונה...',
    bonAppetit: 'בתאבון!',
    exportPdf: 'ייצוא ל-PDF',
    category: 'קטגוריה',
    amount: 'כמות',
    unit: 'יחידה',
    addIngredient: 'הוסף מצרך',
    addStep: 'הוסף שלב',
    translateLoading: 'מתרגם את המתכון...',
    noRecipes: 'אין עדיין מתכונים. הגיע הזמן לבשל!',
    imageDescription: 'תיאור לתמונה',
    ingredientCategories: ['כללי', 'ירקות', 'בשר', 'חלבי', 'תבלינים', 'מאפים'],
    importFromUrl: 'ייבוא מכתובת URL',
    urlPlaceholder: 'הדבק כאן כתובת אתר עם מתכון...',
    importing: 'מייבא מתכון...',
    importError: 'שגיאה בייבוא המתכון. וודא שהכתובת תקינה.',
    manageCategories: 'ניהול קטגוריות',
    categoryNameHe: 'שם קטגוריה (עברית)',
    allCategories: 'הכל',
    uncategorized: 'ללא קטגוריה',
    servings: 'כמות מנות',
    fullPortion: 'מנה מלאה',
    halfPortion: 'חצי מנה',
    fifthPortion: 'חמישית מנה',
    quarterPortion: 'רבע מנה',
    doublePortion: 'מנה כפולה'
  },
  [Language.ES]: {
    appName:'Sabor & Masoret', addRecipe:'Nueva receta', title:'Nombre de la receta', description:'Descripción breve', ingredients:'Ingredientes', instructions:'Preparación', notes:'Notas', oven:'Indicaciones del horno', save:'Guardar receta', cancel:'Cancelar', generateImage:'Generar imagen con IA', uploadImage:'Subir imagen', promptPlaceholder:'Describí el plato para generar una imagen…', bonAppetit:'¡Buen provecho!', exportPdf:'Exportar PDF', category:'Categoría', amount:'Cantidad', unit:'Unidad', addIngredient:'Agregar ingrediente', addStep:'Agregar paso', translateLoading:'Traduciendo la receta…', noRecipes:'Todavía no hay recetas. ¡A cocinar!', imageDescription:'Descripción de la imagen', importFromUrl:'Importar desde un enlace', urlPlaceholder:'Pegá un enlace a una receta…', importing:'Importando receta…', importError:'No se pudo importar la receta. Revisá el enlace.', manageCategories:'Administrar categorías', categoryNameHe:'Nombre en hebreo', allCategories:'Todo', uncategorized:'Sin categoría', servings:'Porciones', fullPortion:'Porción completa', halfPortion:'Media porción', fifthPortion:'Un quinto de porción', quarterPortion:'Un cuarto de porción', doublePortion:'Doble porción', ingredientCategories:['General','Verduras','Carnes','Lácteos','Condimentos','Panificados']
  }
};

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'cat-desserts', [Language.HE]: 'קינוחים' },
  { id: 'cat-main', [Language.HE]: 'מנות עיקריות' },
  { id: 'cat-bakery', [Language.HE]: 'מאפים' },
  { id: 'cat-salads', [Language.HE]: 'סלטים' },
];

export const UNITS: Record<string, Record<Language, string>> = {
  gram: { [Language.HE]: 'גרם', [Language.ES]: 'g' },
  kg: { [Language.HE]: 'ק"ג', [Language.ES]: 'kg' },
  tsp: { [Language.HE]: 'כפית', [Language.ES]: 'cdta.' },
  tbsp: { [Language.HE]: 'כף', [Language.ES]: 'cda.' },
  cup: { [Language.HE]: 'כוס', [Language.ES]: 'taza' },
  pinch: { [Language.HE]: 'קורט', [Language.ES]: 'pizca' },
  drizzle: { [Language.HE]: 'זילוף', [Language.ES]: 'chorrito' },
  drops: { [Language.HE]: 'טיפות', [Language.ES]: 'gotas' },
  units: { [Language.HE]: 'יחידות', [Language.ES]: 'unidades' },
  ml: { [Language.HE]: 'מ"ל', [Language.ES]: 'ml' },
  liters: { [Language.HE]: 'ליטר', [Language.ES]: 'l' },
  none: { [Language.HE]: 'ללא כמות', [Language.ES]: 'Sin cantidad' },
  toTaste: { [Language.HE]: 'לפי הטעם', [Language.ES]: 'A gusto' },
};

// Qualitative amounts use a zero sentinel in storage, never a printed or scaled number.
export const isQualitativeUnit = (unit: string): boolean => unit === 'none' || unit === 'toTaste';
export function formatIngredientQuantity(ingredient: { amount: number; unit: string }, language = Language.HE, scale = 1): string {
  if (ingredient.unit === 'none') return '';
  if (ingredient.unit === 'toTaste') return UNITS.toTaste[language];
  const quantity=Math.round(ingredient.amount * scale * 100) / 100;
  return (language===Language.ES?quantity.toLocaleString('es-AR',{maximumFractionDigits:2,useGrouping:false}):String(quantity)) + ' ' + (UNITS[ingredient.unit]?.[language] || ingredient.unit);
}

const CATEGORY_ES:Record<string,string>={'עוגות':'Tortas','רטבים':'Salsas','מרקים':'Sopas','עוגיות':'Galletitas','תוספות וירקות':'Guarniciones y verduras','מאפים':'Panificados','מנות עיקריות':'Platos principales','סלטים':'Ensaladas',"גלידות לנינג'ה קרימי":'Helados Ninja Creami','קינוחים':'Postres','לחמים':'Panes','מתכונים דלי קלוריות':'Recetas bajas en calorías'};
export const categoryLabel=(cat:Category|undefined,language:Language)=>cat?(language===Language.ES?(cat.es||CATEGORY_ES[cat.he]||cat.he):cat.he):UI_STRINGS[language].uncategorized;
