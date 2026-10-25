(function () {
  window.groupStories = (stories, categoryOrder) => {
    const groups = new Map(categoryOrder.map(category => [category, []]));
    for (const story of stories) {
      if (!groups.has(story.category)) groups.set(story.category, []);
      groups.get(story.category).push(story);
    }
    return [...groups].filter(([, items]) => items.length > 0);
  };
})();