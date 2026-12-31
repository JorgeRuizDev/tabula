<script setup lang="ts">
// Why Tabula has no shared catalog of tabs, and no search that finds one. Each claim cites its official source.
const sources = [
    {
        id: "us-106",
        text: "17 U.S.C. § 106, exclusive rights in copyrighted works. U.S. Copyright Office.",
        href: "https://www.copyright.gov/title17/92chap1.html#106",
    },
    {
        id: "es-lpi",
        text: "Real Decreto Legislativo 1/1996, Ley de Propiedad Intelectual, arts. 11, 17 and 21. BOE.",
        href: "https://www.boe.es/buscar/act.php?id=BOE-A-1996-8930",
    },
    {
        id: "us-512",
        text: "17 U.S.C. § 512, limitations on liability relating to material online. U.S. Copyright Office.",
        href: "https://www.copyright.gov/title17/92chap5.html#512",
    },
    {
        id: "eu-2019-790",
        text: "Directive (EU) 2019/790 on copyright in the Digital Single Market, art. 17. EUR-Lex.",
        href: "https://eur-lex.europa.eu/eli/dir/2019/790/oj",
    },
    {
        id: "soundslice",
        text: "Closing the Soundslice community section, 27 June 2025. Soundslice.",
        href: "https://www.soundslice.com/blog/289/closing-the-soundslice-community-section/",
    },
    {
        id: "songsterr",
        text: "Terms of Service. Songsterr.",
        href: "https://www.songsterr.com/terms",
    },
];
/** The number of a source, as cited in the text */
const cite = (id: string) => sources.findIndex((source) => source.id === id) + 1;
</script>

<template>
    <div class="container my-container community">
        <h1>Community</h1>
        <p class="lead">
            <strong>There are no plans to host a community of tabs, and Tabula will not have a built-in tab search.</strong>
            You bring your own files.
        </p>

        <section>
            <h2>Why</h2>
            <p>
                A tab of a commercial song is an arrangement of it, and only the rights holder may copy, adapt or show it in public, even when fans transcribe it by ear<sup><a
                        :href="`#source-${cite('us-106')}`">{{ cite("us-106") }}</a>,<a :href="`#source-${cite('es-lpi')}`">{{ cite("es-lpi") }}</a></sup>. Hosting tabs, or fetching
                them from other sites, needs licenses from the music publishers. Being free, educational, view-only or quick to take things down does not change that. When users upload
                them, the United States asks the site to remove what is reported<sup><a :href="`#source-${cite('us-512')}`">{{ cite("us-512") }}</a></sup>, and the European Union
                asks it to seek the rights holders' authorisation as well<sup><a :href="`#source-${cite('eu-2019-790')}`">{{ cite("eu-2019-790") }}</a></sup>.
            </p>
        </section>

        <section>
            <h2>Others have tried</h2>
            <ul>
                <li>
                    <strong>Soundslice</strong> had the same player, Guitar Pro import and YouTube sync, with public channels to share them. Music publishers reported more and more
                    copyright violations, and in July 2025 it closed its community, keeping each user's work private<sup><a :href="`#source-${cite('soundslice')}`">{{
                        cite("soundslice") }}</a></sup>.
                </li>
                <li>
                    <strong>Songsterr</strong> can offer a searchable catalog because its content is licensed from music publishers, who get a percentage of its revenue as
                    royalties<sup><a :href="`#source-${cite('songsterr')}`">{{ cite("songsterr") }}</a></sup>.
                </li>
            </ul>
        </section>

        <p class="closing">
            A simple search that finds a song and starts playing would need that kind of licensing. Until then, Tabula only plays the files you already have.
        </p>

        <section class="sources">
            <h2>Sources</h2>
            <ol>
                <li v-for="(source, index) in sources" :id="`source-${index + 1}`" :key="source.id">
                    <a :href="source.href" target="_blank" rel="noopener">{{ source.text }}</a>
                </li>
            </ol>
        </section>
    </div>
</template>

<style scoped lang="scss">
.community {
    max-width: 760px;

    h1 {
        margin-bottom: 1rem;
    }

    .lead {
        padding: 14px 18px;
        border-left: 4px solid var(--mark);
        background: color-mix(in srgb, var(--mark) 8%, transparent);
        font-size: 1.1rem;
    }

    h2 {
        margin: 2rem 0 10px;
        color: var(--accent);
        font-size: 1.25rem;
    }

    li + li {
        margin-top: 8px;
    }

    sup a {
        padding: 0 1px;
        text-decoration: none;
    }

    .closing {
        margin-top: 2rem;
        color: var(--muted);
    }

    .sources {
        font-size: 0.9rem;

        li:target {
            background: color-mix(in srgb, var(--mark) 12%, transparent);
        }
    }
}
</style>
