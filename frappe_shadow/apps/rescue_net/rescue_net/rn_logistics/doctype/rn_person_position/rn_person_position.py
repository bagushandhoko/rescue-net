from frappe.model.document import Document


class RNPersonPosition(Document):
    """Satu titik GPS pelacak orang. Dihapus otomatis setelah 7 hari."""
