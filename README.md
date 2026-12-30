Welcome to your new TanStack Start app! 

# Getting Started

To run this application:

```bash
npm install
npm run dev
```

# Managing pictures

`/manage` is where pictures are uploaded and put into collections and packs. `/puzzle` and `/paint` show whatever is in there, each with collections of its own. On `/paint`, every pack is a category.

To run it on your own computer:

1. `npm install`. It adds `sharp`, which makes the smaller copies.
2. `cp .env.example .env`, then set `MANAGE_PASSWORD` in `.env` to a password of your choice. Without one, nothing can be changed.
3. `npm run dev`, then open http://localhost:3000/manage and sign in.

To open it on an iPad on the same Wi-Fi, start it with `npm run dev -- --host` and use the "Network" address it prints, followed by `/manage`.

Everything is kept in the `data` folder, which git ignores: `library.db`, `pictures/`, and `accounts.db` with passkeys and sign-ins. It's made the first time it's needed. To start over, stop the site and delete the folder. To back up, copy it. `DATA_DIR` puts it somewhere else.

- Each picture is kept twice, as WebP: 640 px for lists, and full size, up to 6,000 px on the long side. The uploaded file isn't kept.
- JPEG, PNG and WebP work, up to 150 MB each.
- The first time the server starts, it adds the 12 pictures the pages started out with, from `public/starter-pictures`. They're like any other after that, and stay away once deleted.
- Progress on a puzzle is kept in people's browsers, by picture and its shape. Swapping a picture for a sharper file of the same shape keeps it, but trimming one or swapping in another shape makes everyone start over.
- A puzzle has at most one piece for every 1,600 pixels of its picture, so about 3,100 × 2,600 px is needed for 5,000 pieces.
- A tag goes away with the last picture that has it.
- Signing in lasts 30 days. Changing the password signs every device out.
- Under "Devices" on the page you can add a passkey, to sign in with your face, fingerprint or device passcode, and sign out a device you've lost. The password keeps working too. If someone else learned it, change it and also remove any passkey there you don't know.
- A passkey only works on the site it was made for: https://leinad.dev on the server and http://localhost:3000 on your computer. Set `SITE_URL` for anywhere else. It has to be https or localhost, so an iPad on the same Wi-Fi needs the password.

The pages use an API: `GET /api/collections?app=puzzle` (or `paint`) lists the collections that aren't hidden with their packs and pictures, and each picture has a `smallUrl` and `fullUrl`. Signing in uses [Better Auth](https://better-auth.com) and is in `src/lib/auth`. The rest of the code is in `src/lib/library`, and only `server/files.server.ts` there knows where the files are.

# Building For Production

To build this application for production:

```bash
npm run build
```

## Testing

This project uses [Vitest](https://vitest.dev/) for testing. You can run the tests with:

```bash
npm run test
```

## Styling

This project uses [Tailwind CSS](https://tailwindcss.com/) for styling.

### Removing Tailwind CSS

If you prefer not to use Tailwind CSS:

1. Remove the demo pages in `src/routes/demo/`
2. Replace the Tailwind import in `src/styles.css` with your own styles
3. Remove `tailwindcss()` from the plugins array in `vite.config.ts`
4. Uninstall the packages: `npm install @tailwindcss/vite tailwindcss -D`

## Linting & Formatting

This project uses [Biome](https://biomejs.dev/) for linting and formatting. The following scripts are available:


```bash
npm run lint
npm run format
npm run check
```


## Shadcn

Add components using the latest version of [Shadcn](https://ui.shadcn.com/).

```bash
pnpm dlx shadcn@latest add button
```



## Routing

This project uses [TanStack Router](https://tanstack.com/router) with file-based routing. Routes are managed as files in `src/routes`.

### Adding A Route

To add a new route to your application just add a new file in the `./src/routes` directory.

TanStack will automatically generate the content of the route file for you.

Now that you have two routes you can use a `Link` component to navigate between them.

### Adding Links

To use SPA (Single Page Application) navigation you will need to import the `Link` component from `@tanstack/react-router`.

```tsx
import { Link } from "@tanstack/react-router";
```

Then anywhere in your JSX you can use it like so:

```tsx
<Link to="/about">About</Link>
```

This will create a link that will navigate to the `/about` route.

More information on the `Link` component can be found in the [Link documentation](https://tanstack.com/router/v1/docs/framework/react/api/router/linkComponent).

### Using A Layout

In the File Based Routing setup the layout is located in `src/routes/__root.tsx`. Anything you add to the root route will appear in all the routes. The route content will appear in the JSX where you render `{children}` in the `shellComponent`.

Here is an example layout that includes a header:

```tsx
import { HeadContent, Scripts, createRootRoute } from '@tanstack/react-router'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'My App' },
    ],
  }),
  shellComponent: ({ children }) => (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <header>
          <nav>
            <Link to="/">Home</Link>
            <Link to="/about">About</Link>
          </nav>
        </header>
        {children}
        <Scripts />
      </body>
    </html>
  ),
})
```

More information on layouts can be found in the [Layouts documentation](https://tanstack.com/router/latest/docs/framework/react/guide/routing-concepts#layouts).

## Server Functions

TanStack Start provides server functions that allow you to write server-side code that seamlessly integrates with your client components.

```tsx
import { createServerFn } from '@tanstack/react-start'

const getServerTime = createServerFn({
  method: 'GET',
}).handler(async () => {
  return new Date().toISOString()
})

// Use in a component
function MyComponent() {
  const [time, setTime] = useState('')
  
  useEffect(() => {
    getServerTime().then(setTime)
  }, [])
  
  return <div>Server time: {time}</div>
}
```

## API Routes

You can create API routes by using the `server` property in your route definitions:

```tsx
import { createFileRoute } from '@tanstack/react-router'
import { json } from '@tanstack/react-start'

export const Route = createFileRoute('/api/hello')({
  server: {
    handlers: {
      GET: () => json({ message: 'Hello, World!' }),
    },
  },
})
```

## Data Fetching

There are multiple ways to fetch data in your application. You can use TanStack Query to fetch data from a server. But you can also use the `loader` functionality built into TanStack Router to load the data for a route before it's rendered.

For example:

```tsx
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/people')({
  loader: async () => {
    const response = await fetch('https://swapi.dev/api/people')
    return response.json()
  },
  component: PeopleComponent,
})

function PeopleComponent() {
  const data = Route.useLoaderData()
  return (
    <ul>
      {data.results.map((person) => (
        <li key={person.name}>{person.name}</li>
      ))}
    </ul>
  )
}
```

Loaders simplify your data fetching logic dramatically. Check out more information in the [Loader documentation](https://tanstack.com/router/latest/docs/framework/react/guide/data-loading#loader-parameters).

# Demo files

Files prefixed with `demo` can be safely deleted. They are there to provide a starting point for you to play around with the features you've installed.

# Learn More

You can learn more about all of the offerings from TanStack in the [TanStack documentation](https://tanstack.com).

For TanStack Start specific documentation, visit [TanStack Start](https://tanstack.com/start).
