"""The words the store sends. Pure."""

from urllib.parse import quote


def text(first_name: str, phrase: str, link: str) -> str:
    return (
        f"Hi {first_name}, your {phrase} is ready to go. See it on before we send it:\n"
        f"{link}\n"
        "Pakka? Tap to send it, change the colour or cancel."
    )


def whatsapp_url(message: str) -> str:
    """Opens WhatsApp with the text filled in. No number: the sender picks the chat, so we never store one."""
    return f"https://wa.me/?text={quote(message, safe='')}"
