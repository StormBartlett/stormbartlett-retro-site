import { search, type Stop } from "./optimizer";

let step: ReturnType<typeof search>;
self.onmessage = ({ data }: MessageEvent<{ points: Stop[]; seed: number } | null>) => {
  if (data) step = search(data.points, data.seed);
  self.postMessage(step());
};
