// A component imported from a .ts file. vue-tsc reads the real component when one .vue imports another.
declare module "*.vue" {
    import type { DefineComponent } from "vue";
    const component: DefineComponent;
    export default component;
}
