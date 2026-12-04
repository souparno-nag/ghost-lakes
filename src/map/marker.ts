export interface MarkerElement {
  className: string
  setAttribute(name: string, value: string): void
}

export interface MarkerDocument {
  createElement(tagName: string): MarkerElement
}

/** A soft selected-place ring; it carries no pin shape or map-only meaning. */
export function createSelectedPlaceMarker(documentLike: MarkerDocument): MarkerElement {
  const element = documentLike.createElement('div')
  element.className = 'selected-place-marker'
  element.setAttribute('aria-hidden', 'true')
  return element
}
