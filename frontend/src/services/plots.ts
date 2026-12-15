import "server-only";

import type { Plot } from "../types/verdia";
import { authorizedFetch } from "./django";

type PlotPage = { count: number; page_size?: number; results: Plot[] };

export async function getPlotOptions() {
  const response = await authorizedFetch("/plots/");
  if (!response.ok) return [];

  const { count, page_size = 20, results }: PlotPage = await response.json();
  const options = [...results];
  for (let page = 2; page <= Math.ceil(count / page_size); page += 1) {
    const next = await authorizedFetch(`/plots/?page=${page}`);
    if (!next.ok) break;
    const items: PlotPage = await next.json();
    options.push(...items.results);
  }
  return options;
}
