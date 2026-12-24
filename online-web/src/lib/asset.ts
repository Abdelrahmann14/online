/** The address of a file in public/, wherever the site is served from (the
 *  root of a domain, or a folder such as GitHub Pages' /online/). */
export const asset = (file: string) => import.meta.env.BASE_URL + file;
