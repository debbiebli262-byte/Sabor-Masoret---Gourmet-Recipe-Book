// Original storybook watercolor vignettes, independent of any individual recipe.
export function chapterArtwork(name:string):string {
  const key = name.trim().toLowerCase();
  const topics:[RegExp,string][]=[
    [/עוגות|עוגה|cake/,'cakes'],
    [/עוגיות|ביסקוויט|cookies/,'cookies'],
    [/קינוח|מתוק|גליד|dessert/,'desserts'],
    [/לחם|לחמים|לחמני|חלות|בייגל|bread/,'bread'],
    [/מאפ|בצק|פיצה|pastr|bakery/,'bakery'],
    [/מרק|soup/,'soups'],
    [/רטב|ממרח|מטבל|תיבול|sauce/,'sauces'],
    [/סלט|salad/,'salads'],
    [/עיקרי|עוף|בשר|דג|פסטה|אורז|main/,'mains'],
  ];
  return '/chapter-illustrations/'+(topics.find(([pattern])=>pattern.test(key))?.[1]??'general')+'.webp';
}
