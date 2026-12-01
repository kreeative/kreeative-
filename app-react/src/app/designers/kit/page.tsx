import type { Metadata } from 'next';
import { ButtonLink } from '@/components/ui/Button';
import { Top } from '../Top';
import styles from '../designers.module.css';

export const metadata: Metadata = {
  title: 'Le kit designer',
  description: 'Créez un modèle de site pour Jehre : les règles, le modèle de départ et la page de test.',
};

const SCRIPT = `<script src="https://jehre.com/connect/jeere-connect.js" data-store="mon-modele" defer></script>`;
const SHEET = `{
  "kit": 1,
  "name": "MON MODÈLE",
  "type": "boutique",
  "designer": "Votre nom",
  "store": "mon-modele",
  "pages": [
    { "path": "", "name": "Accueil", "role": "accueil" },
    { "path": "catalogue/", "name": "Catalogue", "role": "catalogue" },
    { "path": "produit/", "name": "Produit", "role": "produit" },
    { "path": "commande/", "name": "Commande", "role": "commande" },
    { "path": "mentions-legales/", "name": "Mentions légales", "role": "legal" }
  ],
  "colors": [["#16161A", "Encre"], ["#F6F5F2", "Lin"], ["#E4572E", "Corail"]],
  "fonts": ["Poppins"]
}`;
const CARD = `<article class="card" data-jeere-product="p1" data-cat="soins">
  <a href="../produit/"><img data-jeere-photo src="img/photo.webp" alt=""></a>
  <h3 data-jeere-name>Nom du produit</h3>
  <p data-jeere-price>10 000 FCFA</p>
  <button type="button" data-jeere-add>Ajouter au panier</button>
</article>`;
const CATALOG = `<button data-filter="tout" aria-pressed="true">Tout</button>
<button data-filter="soins" aria-pressed="false">Soins</button>

<div class="grid" data-catalog>
  <article data-jeere-product="p1" data-cat="soins">…</article>
  <article data-jeere-product="p2" data-cat="soins">…</article>
</div>`;
const PRODUCT = `<main data-jeere-product="p1" data-jeere-page>
  <img data-jeere-photo src="img/photo.webp" alt="">
  <h1 data-jeere-name>Nom du produit</h1>
  <p data-jeere-price>10 000 FCFA</p>
  <p data-jeere-desc>Description</p>
  <button type="button" data-jeere-add>Ajouter au panier</button>
</main>`;
const CART = `<a href="commande/">Panier <span data-jeere-count>0</span></a>

<div data-jeere-lines>
  <template data-jeere-line>
    <img data-jeere-photo alt=""> <b data-jeere-name></b>
    <button data-jeere-dec>−</button> <span data-jeere-qty></span> <button data-jeere-inc>+</button>
    <span data-jeere-line-total></span>
  </template>
  <template data-jeere-empty><p>Votre panier est vide.</p></template>
</div>`;
const CHECKOUT = `<script src="https://jehre.com/connect/jeere-commande.js" defer></script>

<div data-checkout>
  <form data-checkout-form novalidate>
    <p data-checkout-alert hidden></p>
    <input name="name"> <input name="phone"> <input name="email"> <input name="address"> <textarea name="note"></textarea>
    <select data-communes></select>
    <label data-pay="wave"><input type="radio" name="pay" value="wave"> Wave</label>
    <label data-pay="cod"><input type="radio" name="pay" value="cod" checked> Paiement à la livraison</label>
    <button type="submit" data-checkout-submit>Confirmer la commande</button>
  </form>
  <span data-recap-fee></span> <span data-recap-total></span>
</div>
<div data-merci hidden><p data-merci-eyebrow></p><h1 data-merci-num></h1><p data-merci-text></p><div data-merci-recap></div><div data-merci-actions></div></div>`;
const NAME = `<a class="logo" href="./" data-jeere-logo data-jeere-shop-name>MON MODÈLE</a>
<div data-jeere-social></div>`;

const TOC: [string, string][] = [
  ['comment', 'Comment ça marche'], ['pages', 'Les pages'], ['brancher', 'Brancher Jehre'], ['fiche', 'La fiche jehre.json'],
  ['cartes', 'Les cartes produits'], ['catalogue', 'Le catalogue'], ['produit', 'La page produit'], ['panier', 'Le panier'],
  ['commande', 'La commande'], ['nom', 'Nom et logo'], ['automatique', 'Ce qui est automatique'], ['interdits', 'Les interdits'], ['tester', 'Tester et envoyer'],
];

/** The designers' kit: how a model is made for Jehre, in short sections, with the markup to copy. */
export default function KitPage() {
  return (
    <main className={styles.page}>
      <Top on="kit" />
      <div className={styles.kit}>
        <nav className={styles.toc} aria-label="Sommaire">{TOC.map(([id, t]) => <a key={id} href={`#${id}`}>{t}</a>)}</nav>
        <article className={styles.body}>
          <h1>Le kit designer</h1>
          <p className={styles.lead}>Créez un modèle de site, vendez-le aux boutiques de Jehre. Vous dessinez, Jehre s’occupe des produits, du panier et des paiements.</p>
          <div className={styles.acts}>
            <ButtonLink href="/connect/depart.zip" icon="downArrow">Télécharger le modèle de départ</ButtonLink>
            <ButtonLink variant="secondary" href="/designers/test/" iconEnd="arrow">Tester un modèle</ButtonLink>
          </div>

          <section id="comment">
            <h2>Comment ça marche</h2>
            <ol className={styles.steps}>
              <li><b>1. Dessinez</b>Un site en HTML et CSS, avec l’outil de votre choix.</li>
              <li><b>2. Marquez</b>Ajoutez les repères Jehre : produits, panier, commande.</li>
              <li><b>3. Testez</b>La page de test dit ce qui marche et ce qui manque.</li>
            </ol>
            <p>Chaque boutique qui achète votre modèle y met ses produits, ses textes et ses photos depuis Jehre. Votre code ne change pas.</p>
          </section>

          <section id="pages">
            <h2>Les pages</h2>
            <p>Un modèle boutique a <b>5 pages</b>, chacune dans son dossier :</p>
            <div className={styles.tableBox}><table className={styles.table}>
              <thead><tr><th>Page</th><th>Dossier</th><th>Ce qu’elle montre</th></tr></thead>
              <tbody>
                <tr><td>Accueil</td><td><code>/</code></td><td>La boutique, quelques produits.</td></tr>
                <tr><td>Catalogue</td><td><code>catalogue/</code></td><td>Tous les produits, avec des filtres.</td></tr>
                <tr><td>Produit</td><td><code>produit/</code></td><td>Un produit (le même dessin pour tous).</td></tr>
                <tr><td>Commande</td><td><code>commande/</code></td><td>Le panier et le formulaire.</td></tr>
                <tr><td>Mentions légales</td><td><code>mentions-legales/</code></td><td>Un texte simple.</td></tr>
              </tbody>
            </table></div>
            <p>Chaque page : <code>&lt;html lang=&quot;fr&quot;&gt;</code>, un <code>&lt;title&gt;</code>, la balise <code>viewport</code>, et rien qui dépasse sur un téléphone de 360 px.</p>
          </section>

          <section id="brancher">
            <h2>Brancher Jehre</h2>
            <p>Sur <b>chaque page</b>, dans le <code>&lt;head&gt;</code> :</p>
            <pre className={styles.code}><code>{SCRIPT}</code></pre>
            <p><code>data-store</code> : le nom court de votre modèle, le même partout. Jehre le remplace par celui de chaque boutique.</p>
          </section>

          <section id="fiche">
            <h2>La fiche jehre.json</h2>
            <p>À la racine du modèle. Elle donne le nom, les pages et les couleurs proposées aux boutiques.</p>
            <pre className={styles.code}><code>{SHEET}</code></pre>
          </section>

          <section id="cartes">
            <h2>Les cartes produits</h2>
            <p>Une carte = un élément avec <code>data-jeere-product</code> (p1, p2, p3…). Jehre y met la photo, le nom et le prix de chaque produit.</p>
            <pre className={styles.code}><code>{CARD}</code></pre>
            <p>Le lien de la carte mène à la page produit : Jehre y ajoute le bon produit tout seul.</p>
          </section>

          <section id="catalogue">
            <h2>Le catalogue</h2>
            <p>La grille du catalogue porte <code>data-catalog</code>, ses cartes sont ses enfants directs. Jehre y ajoute autant de cartes que la boutique a de produits, en copiant la dernière.</p>
            <pre className={styles.code}><code>{CATALOG}</code></pre>
            <p>Les boutons de filtre deviennent les catégories de la boutique. Votre script n’a qu’à montrer les cartes dont <code>data-cat</code> correspond.</p>
          </section>

          <section id="produit">
            <h2>La page produit</h2>
            <p>Un seul dessin pour tous les produits. Le bloc principal porte <code>data-jeere-product</code> et <code>data-jeere-page</code>.</p>
            <pre className={styles.code}><code>{PRODUCT}</code></pre>
          </section>

          <section id="panier">
            <h2>Le panier</h2>
            <p>Jehre garde le panier. Vous montrez le nombre d’articles et la liste :</p>
            <pre className={styles.code}><code>{CART}</code></pre>
          </section>

          <section id="commande">
            <h2>La commande</h2>
            <p>Vous dessinez le formulaire, le script de Jehre fait le reste : zones de livraison, moyens de paiement de la boutique, total, envoi, carte bancaire, remerciement.</p>
            <pre className={styles.code}><code>{CHECKOUT}</code></pre>
            <p>Moyens de paiement possibles : <code>wave</code>, <code>orange</code>, <code>mtn</code>, <code>moov</code>, <code>cod</code> (à la livraison), <code>card</code>. Ceux que la boutique n’accepte pas sont cachés.</p>
          </section>

          <section id="nom">
            <h2>Nom et logo</h2>
            <p>Marquez le nom dans l’en-tête et le pied de page. Il devient le nom de la boutique, ou son logo si elle en a un. <code>data-jeere-social</code> reçoit ses réseaux.</p>
            <pre className={styles.code}><code>{NAME}</code></pre>
          </section>

          <section id="automatique">
            <h2>Ce qui est automatique</h2>
            <ul>
              <li>Les titres, textes, boutons et liens deviennent <b>modifiables</b> dans l’éditeur.</li>
              <li>Les photos deviennent <b>remplaçables</b>.</li>
              <li>Les <code>&lt;header&gt;</code>, <code>&lt;section&gt;</code> et <code>&lt;footer&gt;</code> deviennent des <b>sections</b> qu’on peut masquer ou déplacer.</li>
              <li>La monnaie et les prix suivent la boutique (FCFA, $ CA, €…).</li>
            </ul>
          </section>

          <section id="interdits">
            <h2>Les interdits</h2>
            <ul>
              <li>Du texte écrit dans une image (il ne pourrait pas être changé).</li>
              <li>De vraies coordonnées, de faux numéros ou de faux e-mails.</li>
              <li>Des scripts de pistage ou de publicité.</li>
              <li>Le nom ou le logo d’une vraie marque.</li>
              <li>Des photos dont vous n’avez pas les droits.</li>
            </ul>
          </section>

          <section id="tester">
            <h2>Tester et envoyer</h2>
            <p>Mettez votre modèle en ligne (Netlify, Vercel, GitHub Pages…), puis collez son adresse dans la page de test. Elle l’essaie avec une boutique de 16 produits, sur ordinateur et sur téléphone.</p>
            <div className={styles.acts}><ButtonLink href="/designers/test/" iconEnd="arrow">Tester mon modèle</ButtonLink></div>
          </section>
        </article>
      </div>
    </main>
  );
}
