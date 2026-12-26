type Child = Node | string | null | false | undefined;
type Props<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], 'children' | 'style'>> & { class?: string; on?: Partial<{ [E in keyof HTMLElementEventMap]: (event: HTMLElementEventMap[E]) => void }>; attr?: Record<string, string> };
/** An element with its properties, listeners and children. Text is only ever set as text. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props<K> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag), { class: names, on, attr, ...rest } = props;
  Object.assign(element, rest);
  if (names) element.className = names;
  for (const [name, value] of Object.entries(attr ?? {})) element.setAttribute(name, value);
  for (const [event, act] of Object.entries(on ?? {})) element.addEventListener(event, act as EventListener);
  element.append(...children.filter((child): child is Node | string => !!child));
  return element;
}
