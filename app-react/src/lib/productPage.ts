/* The product page of each designer model that sells products. A model draws one page per demo product
   (/produits/<nom>/), not all quite alike; her site shows every product of hers with ONE of them, the one below, so
   that what she changes on « Produit » in the editor (its fixed texts, colours, sections: store.site under the page
   « /produits/ ») shows the same on the page of each of her products. The product itself (name, price, photos,
   description) comes from Produits. Used by the editor (lib/models) and by her site (lib/storeServer). */
export const PRODUCT_PAGE: Record<string, string> = {
  seve: 'produits/gel-vanille/',
  soyeuse: 'produits/tissage-lisse/',
  michou: 'produits/tshirt-masque/',
  anse: 'produits/citrine/',
  // DÉPART (« Partir de zéro »): one product page for every product, told which by ?p=<id>
  depart: 'produit/',
};
/** The key of the product page in store.site (the connector's pagePath() for any /produits/<nom>/). */
export const PRODUCT_KEY = '/produits/';
