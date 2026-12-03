import "./assets/style/app-error.css"

const DEFAULT_ERROR_MESSAGE = "Не удалось загрузить. Обновите страницу."

export type ErrorUIProps = {
	root: HTMLElement
	message?: string
}

export class ErrorUI {
	private readonly root: ErrorUIProps["root"]
	private readonly message: string

	constructor(props: ErrorUIProps) {
		this.root = props.root
		this.message = props.message ?? DEFAULT_ERROR_MESSAGE
	}

	show(error: unknown) {
		console.error(error)
		this.root.replaceChildren()

		const message = document.createElement("p")
		message.className = "app-error"
		message.setAttribute("role", "alert")
		message.textContent = this.message
		this.root.appendChild(message)
	}
}
