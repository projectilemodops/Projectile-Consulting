# How to publish a blog post

You write each post as a simple text file in `blog/posts/`. When you save it on GitHub, the blog page and the article page are built for you, and the post goes live on Vercel and Netlify within a few minutes.

## Write a new post on GitHub

1. Open the repository on github.com and go to the `blog/posts` folder.
2. Open `_template.md`, select all the text and copy it.
3. Go back to `blog/posts`, click **Add file → Create new file**.
4. Name the file with the date and a few words from the title, joined by hyphens, ending in `.md`. For example: `2027-01-05-why-month-end-takes-so-long.md`. The words after the date become the page address.
5. Paste the template and fill in the top section:
   - `title`: the headline.
   - `date`: the publish date, written as `2027-01-05`. A future date makes the post appear on that day.
   - `summary`: one or two sentences shown on the blog page and when the link is shared.
   - `tags`: a few words separated by commas, such as `Operations, Sales`.
   - `cover`: optional picture at the top, such as `images/month-end.jpg`. Leave it empty for the Projectile emblem.
   - `draft`: change to `false` when you want the post to go live. Keep it `true` while you are still writing.
6. Write the article under the second `---` line.
7. Click **Commit changes**.

That's all. Check the **Actions** tab if you want to watch it build. The post is usually live within 2 to 3 minutes.

## Writing tips

- Leave a blank line between paragraphs.
- `## Heading` makes a section heading. `### Smaller heading` makes a smaller one.
- `**bold**` makes bold text.
- `[words to click](https://link.com)` makes a link.
- Start a line with `- ` for a bullet point, or `1. ` for a numbered list.
- Start a line with `> ` for a highlighted quote.
- To add a picture, upload it to `blog/images/` (Add file → Upload files), then write `![what the picture shows](images/picture-name.jpg)`.

## Edit or remove a post

- To edit, open the post file, click the pencil icon, make the change and commit.
- To hide a post without deleting it, change `draft` to `true`.
- To delete it, open the file, click the three dots and choose **Delete file**.
