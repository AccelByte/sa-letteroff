/** Points developers from the home screen to the tutorial served at /tutorial/ (see scripts/tutorial.ts). */
export function TutorialLink() {
  return (
    <section className="panel tutorial-link" aria-labelledby="tutorial-title">
      <h2 id="tutorial-title">Build this with AccelByte</h2>
      <p>
        LetterOff is an AccelByte Gaming Services sample. The developer tutorial shows how its guest login, rooms,
        matchmaking, saves and leaderboards work, and how to set them up in your own namespace.
      </p>
      <a className="tutorial-button" href={`${import.meta.env.BASE_URL}tutorial/`}>
        Open the developer tutorial
      </a>
    </section>
  );
}
