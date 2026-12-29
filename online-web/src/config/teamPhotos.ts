// Team photos that travel with the project, like the teacher's own picture
// (owner's request, 2026-12-29). A photo is named by its person and version, so
// one changed from the dashboard is shown from the server again until its new
// file is put here. The files are in public/team/.

const FILES: Record<string, string> = {
  "ea84dac3-54ec-4b7c-8875-68e9fd3e8f3c@1798231720262": "team/1.jpg",
  "d39d7853-1cdc-45f9-b90c-5e932afe66d0@1798231722585": "team/2.jpg",
  "d6e2a26b-3bd7-4584-acf4-6ba0e2e23e4e@1798231725062": "team/3.jpg",
  "7c4e1f46-41f8-4b8d-abb5-52fea8e52bae@1798231727042": "team/4.jpg",
  "29b9e3d3-3bab-49c4-aedb-152978c1001b@1798231728781": "team/5.jpg",
};

export const teamPhotoFile = (id: string, version: number): string | undefined => FILES[`${id}@${version}`];
