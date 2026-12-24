import type { ControllerDefinition, ExtRequest, ExtResponse } from "expresto-server";

// Handler authoring styles demo (framework docs/controllers.md, "Handler
// Authoring Styles"). Every route below is answered by a differently
// authored handler: inline arrow, named function reference, arrow lambda
// const, and class method reference. All routes are public like the other
// demo snapshot routes, so the catalog and the UI can show them directly.

type StyleAnswer = {
  style: string;
  implementation: string;
  handler: string;
  servedAt: string;
};

function answer(style: string, implementation: string, handler: string): StyleAnswer {
  return { style, implementation, handler, servedAt: new Date().toISOString() };
}

// Style: named function declaration, passed by reference. Directly
// unit-testable without HTTP; the handlers array stays a table of contents.
function serveNamedFunction(_req: ExtRequest, res: ExtResponse): void {
  res.json(
    answer(
      "Named function reference",
      "function declaration + handler: serveNamedFunction",
      "serveNamedFunction"
    )
  );
}

// Style: arrow lambda in a const, passed by reference. Same benefits as the
// named function with lexical `this` from the surrounding scope.
const serveLambda = (_req: ExtRequest, res: ExtResponse): void => {
  res.json(
    answer(
      "Arrow lambda const",
      "const arrow function + handler: serveLambda",
      "serveLambda"
    )
  );
};

// Style: class with arrow class fields, methods passed as references. The
// arrow fields keep `this` bound, so `demo.serve` is safe to hand over; a
// plain method would need an explicit bind. The constructor injects the
// shared collaborator (here: a label) once for all handlers.
class HandlerStylesDemo {
  constructor(private readonly origin: string) {}

  serve = (_req: ExtRequest, res: ExtResponse): void => {
    res.json(
      answer(
        "Class method reference",
        `arrow class field + handler: demo.serve (this.origin = "${this.origin}")`,
        "HandlerStylesDemo.serve"
      )
    );
  };
}

const demo = new HandlerStylesDemo("handler-styles-demo");

const handlerStylesController: ControllerDefinition = {
  route: "/demo/handler-styles",
  handlers: [
    {
      method: "get",
      path: "/",
      secure: false,
      // Style: inline arrow (baseline). Right choice for short one-off
      // handlers; here it answers the styles index.
      handler: (_req: ExtRequest, res: ExtResponse) => {
        res.json({
          description:
            "The same controller answers four routes with four documented handler authoring styles. The loader treats them all identically.",
          styles: [
            { path: "/api/demo/handler-styles/inline", style: "Inline arrow (baseline)" },
            { path: "/api/demo/handler-styles/named", style: "Named function reference" },
            { path: "/api/demo/handler-styles/lambda", style: "Arrow lambda const" },
            { path: "/api/demo/handler-styles/class", style: "Class method reference" }
          ]
        });
      }
    },
    {
      method: "get",
      path: "/inline",
      secure: false,
      handler: (_req: ExtRequest, res: ExtResponse) => {
        res.json(
          answer(
            "Inline arrow (baseline)",
            "handler written directly inside the handlers array",
            "inline"
          )
        );
      }
    },
    {
      method: "get",
      path: "/named",
      secure: false,
      handler: serveNamedFunction
    },
    {
      method: "get",
      path: "/lambda",
      secure: false,
      handler: serveLambda
    },
    {
      method: "get",
      path: "/class",
      secure: false,
      handler: demo.serve
    }
  ]
};

export default handlerStylesController;
