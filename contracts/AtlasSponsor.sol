// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

contract AtlasSponsor {
    uint256 public constant AMOUNT = 0.001 ether;
    uint256 public constant INTERVAL = 7 days;
    uint256 public constant LIMIT = 100;

    address public owner;
    address public runner;
    bool public enabled;
    address[] private members;
    mapping(address => uint256) public nextPayment;
    uint256 private cursor;
    bool private paying;

    event Enrolled(address indexed wallet);
    event Paid(address indexed wallet, uint256 amount);

    constructor(address automationRunner) {
        require(automationRunner != address(0) && block.chainid == 11155111, "Sepolia only");
        owner = msg.sender;
        runner = automationRunner;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "Owner only");
        _;
    }

    receive() external payable {}

    function enroll(address[] calldata wallets) external onlyOwner {
        for (uint256 i; i < wallets.length; ++i) {
            address wallet = wallets[i];
            require(wallet != address(0) && wallet != address(this), "Invalid wallet");
            if (nextPayment[wallet] != 0) continue;
            require(members.length < LIMIT, "Cohort full");
            nextPayment[wallet] = block.timestamp;
            members.push(wallet);
            emit Enrolled(wallet);
        }
    }

    function cohort() external view returns (address[] memory) {
        return members;
    }

    function setEnabled(bool active) external onlyOwner {
        enabled = active;
    }

    function dueCount() external view returns (uint256 due) {
        if (!enabled) return 0;
        for (uint256 i; i < members.length; ++i) {
            if (nextPayment[members[i]] <= block.timestamp) ++due;
        }
        uint256 funded = address(this).balance / AMOUNT;
        return due < funded ? due : funded;
    }

    function payDue() external {
        require(msg.sender == runner || msg.sender == owner, "Runner only");
        require(enabled && !paying, "Inactive");
        paying = true;
        uint256 size = members.length;
        uint256 paid;
        for (uint256 i; i < size && address(this).balance >= AMOUNT; ++i) {
            address wallet = members[cursor];
            cursor = (cursor + 1) % size;
            uint256 due = nextPayment[wallet];
            if (due > block.timestamp) continue;
            // Unix epoch was a Thursday. Offset rounds to Monday UTC.
            nextPayment[wallet] = ((block.timestamp + 3 days) / INTERVAL + 1) * INTERVAL - 3 days;
            (bool ok,) = wallet.call{value: AMOUNT, gas: 30000}("");
            if (ok) {
                ++paid;
                emit Paid(wallet, AMOUNT);
            } else {
                nextPayment[wallet] = due;
            }
        }
        require(paid != 0, "No payments");
        paying = false;
    }

    function withdraw() external onlyOwner {
        require(!enabled && !paying, "Pause first");
        (bool ok,) = owner.call{value: address(this).balance}("");
        require(ok, "Withdrawal failed");
    }
}
