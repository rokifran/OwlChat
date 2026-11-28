# Flowchart Algoritma Bubble Sort

```mermaid
flowchart TD
    A(["Mulai"]) --> B[/"Input n dan array arr[0..n-1]"/]
    B --> C["i = 0"]
    C --> D{"i < n - 1 ?"}
    D -- Ya --> E["j = 0"]
    E --> F{"j < n - 1 - i ?"}
    F -- Ya --> G{"arr[j] > arr[j+1] ?"}
    G -- Ya --> H["Tukar arr[j] dan arr[j+1]"]
    G -- Tidak --> I["j = j + 1"]
    H --> I
    I --> F
    F -- Tidak --> J["i = i + 1"]
    J --> D
    D -- Tidak --> K[/"Output array terurut"/]
    K --> L(["Selesai"])

    style A fill:#C8E6C9,stroke:#2E7D32
    style L fill:#C8E6C9,stroke:#2E7D32
    style B fill:#BBDEFB,stroke:#1565C0
    style K fill:#BBDEFB,stroke:#1565C0
    style C fill:#FFF9C4,stroke:#F9A825
    style E fill:#FFF9C4,stroke:#F9A825
    style H fill:#FFF9C4,stroke:#F9A825
    style I fill:#FFF9C4,stroke:#F9A825
    style J fill:#FFF9C4,stroke:#F9A825
    style D fill:#FFE0B2,stroke:#EF6C00
    style F fill:#FFE0B2,stroke:#EF6C00
    style G fill:#FFE0B2,stroke:#EF6C00
```
