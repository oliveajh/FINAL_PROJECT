export const pilotCategories = [
  { id: 'museum', label: 'Museums', geo: ['entertainment.museum'], osm: ['tourism=museum'] },
  { id: 'park', label: 'Parks', geo: ['leisure.park'], osm: ['leisure=park'] },
  { id: 'attraction', label: 'Tourist attractions', geo: ['tourism.attraction'], osm: ['tourism=attraction', 'tourism=viewpoint'] },
  { id: 'restaurant', label: 'Restaurants', geo: ['catering.restaurant'], osm: ['amenity=restaurant'] },
  { id: 'landmark', label: 'Historic landmarks', geo: ['tourism.sights'], osm: ['historic'] },
  { id: 'hiking', label: 'Hikes and trails', geo: [], osm: ['route=hiking'] },
  { id: 'outdoor', label: 'Outdoor recreation', geo: ['natural', 'sport', 'camping'], osm: ['natural', 'sport', 'tourism=camp_site'] },
] as const

export function pilotCategoryForOsm(tags: Record<string, string>) {
  return pilotCategories.find((category) => category.osm.some((selector) => {
    const [key, value] = selector.split('=')
    return value ? tags[key] === value : Boolean(tags[key])
  }))
}

export function pilotCategoryForGeo(categories: string[], raw?: Record<string, unknown>) {
  if (raw?.route === 'hiking') return pilotCategories.find((category) => category.id === 'hiking')
  return pilotCategories.find((category) => category.geo.some((key) =>
    categories.some((item) => item === key || item.startsWith(key + '.'))))
}
